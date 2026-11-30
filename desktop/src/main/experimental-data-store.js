const fs = require('fs');
const path = require('path');
const initSqlJs = require('sql.js');
const JSZip = require('jszip');

async function createExperimentalDataStore({ userDataPath, secretsManager = null }) {
    const dbDir = path.join(userDataPath, 'experimental-data');
    fs.mkdirSync(dbDir, { recursive: true });
    const dbPath    = path.join(dbDir, 'synbio-experiments.sqlite');
    const dbEncPath = path.join(dbDir, 'synbio-experiments.sqlite.enc');

    const SQL = await initSqlJs();
    let db;
    let loadedStorePath = null;

    // Encryption is enabled when we have a ready, unlocked vault. Otherwise
    // fall back to plaintext so the app keeps working in degraded environments
    // (e.g. headless CI, first launch before the vault is configured).
    function encryptionActive() {
        try { return Boolean(secretsManager && secretsManager.isReady() && !secretsManager.isLocked()); }
        catch (_) { return false; }
    }

    function quarantineInvalidStore(filePath) {
        if (!filePath || !fs.existsSync(filePath)) return '';

        const backupPath = `${filePath}.corrupt-${Date.now()}.bak`;
        fs.renameSync(filePath, backupPath);
        return backupPath;
    }

    if (fs.existsSync(dbEncPath) && secretsManager) {
        // Encrypted store path. We try to decrypt; if the vault is locked we
        // surface a clear error so the caller can prompt the user to unlock.
        try {
            const cipherBuf = fs.readFileSync(dbEncPath);
            const plain = secretsManager.decrypt(cipherBuf, { audit: 'experimental-data:open' });
            const sqliteBytes = Uint8Array.from(plain);
            db = new SQL.Database(sqliteBytes);
            loadedStorePath = dbEncPath;
            try { plain.fill(0); } catch (_) {}
        } catch (err) {
            const wrapped = new Error(`No se pudo descifrar la base de datos experimental: ${err.message}`);
            wrapped.code = err.code || 'DECRYPT_FAILED';
            throw wrapped;
        }
    } else if (fs.existsSync(dbPath)) {
        const fileBuffer = fs.readFileSync(dbPath);
        db = new SQL.Database(fileBuffer);
        loadedStorePath = dbPath;
        // Opportunistic migration to encrypted-at-rest on the first persist.
    } else {
        db = new SQL.Database();
    }

    try {
        db.run('PRAGMA foreign_keys = ON');
        initSchema(db);
    } catch (err) {
        const message = String(err?.message || err || 'unknown error');
        const recoverable = loadedStorePath && /not a database|malformed|file is not a database/i.test(message);

        if (!recoverable) throw err;

        try { db.close(); } catch (_) {}

        let backupPath = '';
        try {
            backupPath = quarantineInvalidStore(loadedStorePath);
        } catch (backupError) {
            const wrapped = new Error(`Base experimental inválida y no se pudo aislar el fichero corrupto: ${backupError.message}`);
            wrapped.cause = err;
            throw wrapped;
        }

        console.warn(`[ExperimentalDataStore] Base inválida detectada en ${loadedStorePath}; se recrea una base limpia.${backupPath ? ` Backup: ${backupPath}` : ''} Motivo: ${message}`);
        db = new SQL.Database();
        db.run('PRAGMA foreign_keys = ON');
        initSchema(db);
    }

    _persist();

    // ── SQL helpers ─────────────────────────────────────────────────────
    function _persist() {
        const data = db.export();
        const buf  = Buffer.from(data);
        if (encryptionActive()) {
            const envelope = secretsManager.encrypt(buf, { audit: 'experimental-data:write' });
            // Atomic write to .enc, then drop the legacy plaintext if it exists.
            const tmp = `${dbEncPath}.tmp-${process.pid}`;
            fs.writeFileSync(tmp, envelope, { mode: 0o600 });
            try { fs.chmodSync(tmp, 0o600); } catch (_) {}
            fs.renameSync(tmp, dbEncPath);
            if (fs.existsSync(dbPath)) {
                try { fs.unlinkSync(dbPath); } catch (_) {}
            }
        } else {
            fs.writeFileSync(dbPath, buf);
        }
    }


    function _run(sql, params) {
        db.run(sql, params);
    }

    function _get(sql, params) {
        const stmt = db.prepare(sql);
        if (params) stmt.bind(params);
        if (!stmt.step()) { stmt.free(); return null; }
        const row = stmt.getAsObject();
        stmt.free();
        return row;
    }

    function _all(sql, params) {
        const stmt = db.prepare(sql);
        if (params) stmt.bind(params);
        const rows = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        stmt.free();
        return rows;
    }

    // ── Public API ──────────────────────────────────────────────────────
    function upsertProtocol(protocol) {
        if (!protocol || !protocol.id) throw new Error('Protocolo inválido: falta id.');
        if (!protocol.title) throw new Error('Protocolo inválido: falta title.');

        const experiment = deriveExperiment(protocol);
        const parts = deriveParts(protocol, experiment.id);
        const results = deriveResults(protocol, experiment.id);
        const measurements = deriveMeasurements(protocol, experiment.id, results);
        const notes = deriveNotes(protocol, experiment.id);

        db.run('BEGIN TRANSACTION');
        try {
            _run(`INSERT INTO protocols (id,title,version,status,author_name,author_site_id,organism,project_code,biosafety_level,created_at,updated_at,json_payload)
                  VALUES ($id,$title,$version,$status,$author_name,$author_site_id,$organism,$project_code,$biosafety_level,$created_at,$updated_at,$json_payload)
                  ON CONFLICT(id) DO UPDATE SET title=excluded.title,version=excluded.version,status=excluded.status,author_name=excluded.author_name,
                  author_site_id=excluded.author_site_id,organism=excluded.organism,project_code=excluded.project_code,biosafety_level=excluded.biosafety_level,
                  created_at=excluded.created_at,updated_at=excluded.updated_at,json_payload=excluded.json_payload`, {
                $id: protocol.id, $title: protocol.title, $version: protocol.version || '1.0.0',
                $status: protocol.status || 'draft', $author_name: protocol.author?.name || 'Unknown',
                $author_site_id: protocol.author?.siteId || 'local-user', $organism: protocol.metadata?.organism || '',
                $project_code: protocol.metadata?.project_code || '', $biosafety_level: Number(protocol.metadata?.biosafety_level || 1),
                $created_at: protocol.metadata?.created_at || new Date().toISOString(),
                $updated_at: protocol.metadata?.updated_at || new Date().toISOString(),
                $json_payload: JSON.stringify(protocol),
            });

            _run('DELETE FROM experiments WHERE protocol_id = $pid', { $pid: protocol.id });
            _run('DELETE FROM parts WHERE protocol_id = $pid', { $pid: protocol.id });
            _run('DELETE FROM results WHERE protocol_id = $pid', { $pid: protocol.id });
            _run('DELETE FROM measurements WHERE protocol_id = $pid', { $pid: protocol.id });
            _run('DELETE FROM notes WHERE protocol_id = $pid', { $pid: protocol.id });
            _run('DELETE FROM experimental_search WHERE protocol_id = $pid', { $pid: protocol.id });

            _insertExperiment(experiment);
            _indexEntity('protocol', protocol.id, protocol.id, protocol.title, buildProtocolSearchBody(protocol), protocol.metadata?.project_code || '');
            _indexEntity('experiment', experiment.id, protocol.id, experiment.title, experiment.summary || '', experiment.assay_type || '');

            for (const part of parts) {
                _insertPart(part);
                _indexEntity('part', part.id, protocol.id, part.name, `${part.part_type || ''} ${part.sequence || ''}`.trim(), part.metadata_json || '');
            }
            for (const result of results) {
                _insertResult(result);
                _indexEntity('result', result.id, protocol.id, result.name, result.summary || '', result.result_type || '');
            }
            for (const measurement of measurements) {
                _insertMeasurement(measurement);
                _indexEntity('measurement', measurement.id, protocol.id, measurement.analyte || 'Measurement', `${measurement.value} ${measurement.unit || ''} ${measurement.timepoint || ''}`.trim(), measurement.metadata_json || '');
            }
            for (const note of notes) {
                _insertNote(note);
                _indexEntity('note', note.id, protocol.id, note.title, note.body || '', note.note_type || '');
            }

            db.run('COMMIT');
        } catch (err) {
            db.run('ROLLBACK');
            throw err;
        }
        _persist();
        return getProtocol(protocol.id);
    }

    function getProtocol(id) {
        const row = _get('SELECT json_payload FROM protocols WHERE id = $id', { $id: id });
        if (!row) return null;
        return JSON.parse(row.json_payload);
    }

    function listProtocols() {
        return _all('SELECT json_payload FROM protocols ORDER BY updated_at DESC').map(r => JSON.parse(r.json_payload));
    }

    function deleteProtocol(protocolId) {
        db.run('BEGIN TRANSACTION');
        try {
            _run('DELETE FROM experiments WHERE protocol_id = $pid', { $pid: protocolId });
            _run('DELETE FROM parts WHERE protocol_id = $pid', { $pid: protocolId });
            _run('DELETE FROM results WHERE protocol_id = $pid', { $pid: protocolId });
            _run('DELETE FROM measurements WHERE protocol_id = $pid', { $pid: protocolId });
            _run('DELETE FROM notes WHERE protocol_id = $pid', { $pid: protocolId });
            _run('DELETE FROM experimental_search WHERE protocol_id = $pid', { $pid: protocolId });
            _run('DELETE FROM protocols WHERE id = $id', { $id: protocolId });
            db.run('COMMIT');
        } catch (err) {
            db.run('ROLLBACK');
            throw err;
        }
        _persist();
        return true;
    }

    function upsertDesignReview(review) {
        if (!review || !review.id) throw new Error('Design review inválido: falta id.');
        if (!review.title) throw new Error('Design review inválido: falta title.');

        const reviewId = String(review.id);
        const linkedProtocolId = String(review.linked_protocol || `review:${reviewId}`);
        const authorName = review.author?.name || 'Unknown';
        const authorSiteId = review.author?.siteId || 'local-user';
        const createdAt = review.created_at || new Date().toISOString();
        const updatedAt = review.updated_at || new Date().toISOString();
        const mergedAt = review.merged_at || null;

        db.run('BEGIN TRANSACTION');
        try {
            _run(`INSERT INTO design_reviews (
                    id, linked_protocol_id, title, status, author_name, author_site_id,
                    created_at, updated_at, merged_at, json_payload
                  ) VALUES (
                    $id, $linked_protocol_id, $title, $status, $author_name, $author_site_id,
                    $created_at, $updated_at, $merged_at, $json_payload
                  )
                  ON CONFLICT(id) DO UPDATE SET
                    linked_protocol_id=excluded.linked_protocol_id,
                    title=excluded.title,
                    status=excluded.status,
                    author_name=excluded.author_name,
                    author_site_id=excluded.author_site_id,
                    created_at=excluded.created_at,
                    updated_at=excluded.updated_at,
                    merged_at=excluded.merged_at,
                    json_payload=excluded.json_payload`, {
                $id: reviewId,
                $linked_protocol_id: linkedProtocolId,
                $title: review.title,
                $status: review.status || 'draft',
                $author_name: authorName,
                $author_site_id: authorSiteId,
                $created_at: createdAt,
                $updated_at: updatedAt,
                $merged_at: mergedAt,
                $json_payload: JSON.stringify(review),
            });

            _run(`DELETE FROM experimental_search
                  WHERE entity_type = 'design_review' AND entity_id = $id`, { $id: reviewId });
            _indexEntity(
                'design_review',
                reviewId,
                linkedProtocolId,
                review.title,
                buildDesignReviewSearchBody(review),
                [review.status || '', authorName, (review.labels || []).join(' ')].filter(Boolean).join(' ')
            );

            db.run('COMMIT');
        } catch (err) {
            db.run('ROLLBACK');
            throw err;
        }

        _persist();
        return getDesignReview(reviewId);
    }

    function getDesignReview(id) {
        const row = _get('SELECT json_payload FROM design_reviews WHERE id = $id', { $id: id });
        if (!row) return null;
        return JSON.parse(row.json_payload);
    }

    function listDesignReviews() {
        return _all('SELECT json_payload FROM design_reviews ORDER BY updated_at DESC').map(r => JSON.parse(r.json_payload));
    }

    function deleteDesignReview(reviewId) {
        db.run('BEGIN TRANSACTION');
        try {
            _run(`DELETE FROM experimental_search
                  WHERE entity_type = 'design_review' AND entity_id = $id`, { $id: reviewId });
            _run('DELETE FROM design_reviews WHERE id = $id', { $id: reviewId });
            db.run('COMMIT');
        } catch (err) {
            db.run('ROLLBACK');
            throw err;
        }
        _persist();
        return true;
    }

    function search(query, limit = 30) {
        const text = String(query || '').trim();
        if (!text) return [];
        const matchQuery = text.split(/\s+/).map(t => `${t.replace(/"/g, '""')}*`).join(' ');
        const cappedLimit = Math.min(Math.max(Number(limit) || 30, 1), 100);
        return _all(`SELECT entity_type AS entityType, entity_id AS entityId, protocol_id AS protocolId,
            title, snippet(experimental_search, '<mark>', '</mark>', ' … ', -1, 14) AS snippet
            FROM experimental_search WHERE experimental_search MATCH $q
            LIMIT $lim`,
            { $q: matchQuery, $lim: cappedLimit });
    }

    function getStats() {
        const row = _get(`SELECT
            (SELECT COUNT(*) FROM protocols) AS protocols,
            (SELECT COUNT(*) FROM experiments) AS experiments,
            (SELECT COUNT(*) FROM parts) AS parts,
            (SELECT COUNT(*) FROM results) AS results,
            (SELECT COUNT(*) FROM measurements) AS measurements,
            (SELECT COUNT(*) FROM notes) AS notes,
            (SELECT COUNT(*) FROM design_reviews) AS design_reviews,
            (SELECT COUNT(*) FROM inventory_batches) AS inventory_batches,
            (SELECT COUNT(*) FROM inventory_usage_events) AS inventory_usage_events`);
        return {
            databasePath: dbPath,
            protocols: row.protocols,
            experiments: row.experiments,
            parts: row.parts,
            results: row.results,
            measurements: row.measurements,
            notes: row.notes,
            designReviews: row.design_reviews,
            inventoryBatches: row.inventory_batches,
            inventoryUsageEvents: row.inventory_usage_events,
        };
    }

    function upsertInventoryBatch(batch) {
        const now = new Date().toISOString();
        const existing = batch?.id ? _get('SELECT * FROM inventory_batches WHERE id = $id', { $id: batch.id }) : null;
        const stockType = normalizeStockType(batch?.stockType || batch?.stock_type || existing?.stock_type || 'reagent');
        const name = String(batch?.name || existing?.name || '').trim();
        const batchCode = String(batch?.batchCode || batch?.batch_code || existing?.batch_code || '').trim();
        if (!name) throw new Error('El inventario requiere un nombre de stock.');
        if (!batchCode) throw new Error('El inventario requiere un código de batch o lote.');

        const id = String(batch?.id || existing?.id || randomId(`batch:${stockType}`));
        const quantityInitial = toFiniteNumber(
            batch?.quantityInitial ?? batch?.quantity_initial ?? existing?.quantity_initial ?? batch?.quantityAvailable ?? batch?.quantity_available ?? existing?.quantity_available ?? 0,
            'quantityInitial'
        );
        const quantityAvailable = toFiniteNumber(
            batch?.quantityAvailable ?? batch?.quantity_available ?? existing?.quantity_available ?? quantityInitial,
            'quantityAvailable'
        );
        const quantityUnit = String(batch?.quantityUnit || batch?.quantity_unit || existing?.quantity_unit || '').trim();
        const concentration = nullableFiniteNumber(batch?.concentration ?? existing?.concentration);
        const concentrationUnit = String(batch?.concentrationUnit || batch?.concentration_unit || existing?.concentration_unit || '').trim();
        const expiryDate = normalizeDateInput(batch?.expiryDate || batch?.expiry_date || existing?.expiry_date || '');
        const metadata = {
            supplier: String(batch?.supplier || existing?.supplier || '').trim(),
            catalogNumber: String(batch?.catalogNumber || batch?.catalog_number || existing?.catalog_number || '').trim(),
            storageLocation: String(batch?.storageLocation || batch?.storage_location || existing?.storage_location || '').trim(),
            storageTemperatureC: nullableFiniteNumber(batch?.storageTemperatureC ?? batch?.storage_temperature_c ?? existing?.storage_temperature_c),
            openedAt: normalizeDateInput(batch?.openedAt || batch?.opened_at || existing?.opened_at || ''),
            notes: String(batch?.notes || existing?.notes || '').trim(),
            supplierBatchRef: String(batch?.supplierBatchRef || batch?.supplier_batch_ref || existing?.supplier_batch_ref || '').trim(),
        };
        const status = deriveInventoryStatus({
            requestedStatus: batch?.status || existing?.status || 'active',
            quantityAvailable,
            expiryDate,
        });

        _run(`INSERT INTO inventory_batches (
                id, stock_type, name, batch_code, supplier, catalog_number, storage_location,
                storage_temperature_c, concentration, concentration_unit,
                quantity_initial, quantity_available, quantity_unit, expiry_date,
                opened_at, status, notes, supplier_batch_ref, created_at, updated_at, metadata_json
              ) VALUES (
                $id, $stock_type, $name, $batch_code, $supplier, $catalog_number, $storage_location,
                $storage_temperature_c, $concentration, $concentration_unit,
                $quantity_initial, $quantity_available, $quantity_unit, $expiry_date,
                $opened_at, $status, $notes, $supplier_batch_ref, $created_at, $updated_at, $metadata_json
              )
              ON CONFLICT(id) DO UPDATE SET
                stock_type=excluded.stock_type,
                name=excluded.name,
                batch_code=excluded.batch_code,
                supplier=excluded.supplier,
                catalog_number=excluded.catalog_number,
                storage_location=excluded.storage_location,
                storage_temperature_c=excluded.storage_temperature_c,
                concentration=excluded.concentration,
                concentration_unit=excluded.concentration_unit,
                quantity_initial=excluded.quantity_initial,
                quantity_available=excluded.quantity_available,
                quantity_unit=excluded.quantity_unit,
                expiry_date=excluded.expiry_date,
                opened_at=excluded.opened_at,
                status=excluded.status,
                notes=excluded.notes,
                supplier_batch_ref=excluded.supplier_batch_ref,
                updated_at=excluded.updated_at,
                metadata_json=excluded.metadata_json`, {
            $id: id,
            $stock_type: stockType,
            $name: name,
            $batch_code: batchCode,
            $supplier: metadata.supplier,
            $catalog_number: metadata.catalogNumber,
            $storage_location: metadata.storageLocation,
            $storage_temperature_c: metadata.storageTemperatureC,
            $concentration: concentration,
            $concentration_unit: concentrationUnit,
            $quantity_initial: quantityInitial,
            $quantity_available: quantityAvailable,
            $quantity_unit: quantityUnit,
            $expiry_date: expiryDate,
            $opened_at: metadata.openedAt,
            $status: status,
            $notes: metadata.notes,
            $supplier_batch_ref: metadata.supplierBatchRef,
            $created_at: existing?.created_at || now,
            $updated_at: now,
            $metadata_json: JSON.stringify(metadata),
        });

        _persist();
        return getInventoryBatch(id);
    }

    function getInventoryBatch(batchId) {
        const row = _get('SELECT * FROM inventory_batches WHERE id = $id', { $id: batchId });
        return row ? mapInventoryBatch(row) : null;
    }

    function listInventory(options = {}) {
        const query = String(options.query || '').trim().toLowerCase();
        const stockType = String(options.stockType || '').trim().toLowerCase();
        const status = String(options.status || '').trim().toLowerCase();
        const includeArchived = !!options.includeArchived;
        const alertOnly = !!options.alertOnly;

        return _all('SELECT * FROM inventory_batches ORDER BY updated_at DESC').map(mapInventoryBatch).filter(batch => {
            if (!includeArchived && ['discarded', 'archived'].includes(batch.status)) return false;
            if (stockType && batch.stockType !== stockType) return false;
            if (status && batch.status !== status) return false;
            if (query) {
                const haystack = [
                    batch.name,
                    batch.batchCode,
                    batch.supplier,
                    batch.catalogNumber,
                    batch.storageLocation,
                    batch.notes,
                ].join(' ').toLowerCase();
                if (!haystack.includes(query)) return false;
            }
            if (alertOnly && batch.alert.severity === 'ok') return false;
            return true;
        });
    }

    function listInventoryAlerts(daysAhead = 30) {
        const horizon = Math.max(0, Number(daysAhead) || 30);
        return listInventory({ includeArchived: false }).filter(batch => {
            return batch.alert.severity === 'expired' || (batch.alert.daysToExpiry != null && batch.alert.daysToExpiry <= horizon);
        });
    }

    function recordInventoryUsage(event) {
        const batchId = String(event?.batchId || event?.batch_id || '').trim();
        const batch = batchId ? _get('SELECT * FROM inventory_batches WHERE id = $id', { $id: batchId }) : null;
        if (!batch) throw new Error('No se encontró el batch de inventario solicitado.');

        const quantityUsed = toFiniteNumber(event?.quantityUsed ?? event?.quantity_used, 'quantityUsed');
        if (quantityUsed <= 0) throw new Error('La cantidad consumida debe ser mayor que cero.');

        const quantityUnit = String(event?.quantityUnit || event?.quantity_unit || batch.quantity_unit || '').trim();
        if (batch.quantity_unit && quantityUnit && batch.quantity_unit !== quantityUnit) {
            throw new Error(`Unidad incompatible: el batch usa ${batch.quantity_unit} y el consumo llegó en ${quantityUnit}.`);
        }
        const remaining = Number(batch.quantity_available) - quantityUsed;
        if (remaining < -1e-9) {
            throw new Error(`Stock insuficiente. Disponible: ${batch.quantity_available} ${batch.quantity_unit || ''}`.trim());
        }

        const protocolId = nullableText(event?.protocolId || event?.protocol_id);
        const experimentId = nullableText(event?.experimentId || event?.experiment_id || (protocolId ? `exp:${protocolId}` : ''));
        const metadata = {
            protocolTitle: String(event?.protocolTitle || '').trim(),
            experimentTitle: String(event?.experimentTitle || '').trim(),
            aliquotLabel: String(event?.aliquotLabel || event?.aliquot_label || '').trim(),
            consumedBy: String(event?.consumedBy || '').trim(),
        };
        const usageId = randomId('usage');
        const createdAt = new Date().toISOString();
        const status = deriveInventoryStatus({
            requestedStatus: batch.status,
            quantityAvailable: Math.max(0, remaining),
            expiryDate: batch.expiry_date,
        });

        db.run('BEGIN TRANSACTION');
        try {
            _run(`UPDATE inventory_batches
                  SET quantity_available = $quantity_available,
                      status = $status,
                      updated_at = $updated_at
                  WHERE id = $id`, {
                $quantity_available: Math.max(0, remaining),
                $status: status,
                $updated_at: createdAt,
                $id: batchId,
            });
            _run(`INSERT INTO inventory_usage_events (
                    id, batch_id, protocol_id, experiment_id, event_type,
                    quantity_value, quantity_unit, aliquot_label, operator_name,
                    notes, created_at, metadata_json
                  ) VALUES (
                    $id, $batch_id, $protocol_id, $experiment_id, $event_type,
                    $quantity_value, $quantity_unit, $aliquot_label, $operator_name,
                    $notes, $created_at, $metadata_json
                  )`, {
                $id: usageId,
                $batch_id: batchId,
                $protocol_id: protocolId,
                $experiment_id: experimentId,
                $event_type: 'consume',
                $quantity_value: quantityUsed,
                $quantity_unit: quantityUnit || batch.quantity_unit || '',
                $aliquot_label: metadata.aliquotLabel,
                $operator_name: String(event?.operatorName || event?.operator_name || 'Unknown').trim(),
                $notes: String(event?.notes || '').trim(),
                $created_at: createdAt,
                $metadata_json: JSON.stringify(metadata),
            });
            db.run('COMMIT');
        } catch (err) {
            db.run('ROLLBACK');
            throw err;
        }

        _persist();
        return {
            batch: getInventoryBatch(batchId),
            event: getInventoryUsageEvent(usageId),
        };
    }

    function getInventoryTraceability(batchId) {
        const batch = getInventoryBatch(batchId);
        if (!batch) throw new Error('No se encontró el batch solicitado para trazabilidad.');

        const usageEvents = _all(`SELECT
                e.*, p.title AS protocol_title, p.status AS protocol_status,
                ex.title AS experiment_title
            FROM inventory_usage_events e
            LEFT JOIN protocols p ON p.id = e.protocol_id
            LEFT JOIN experiments ex ON ex.id = e.experiment_id
            WHERE e.batch_id = $batch_id
            ORDER BY e.created_at DESC`, { $batch_id: batchId }).map(mapInventoryUsageEvent);

        const protocols = [];
        const seen = new Set();
        for (const event of usageEvents) {
            const key = event.protocolId || event.protocolTitleSnapshot;
            if (!key || seen.has(key)) continue;
            seen.add(key);
            protocols.push({
                protocolId: event.protocolId,
                protocolTitle: event.protocolTitle,
                protocolStatus: event.protocolStatus,
                experimentId: event.experimentId,
                experimentTitle: event.experimentTitle,
                firstUsedAt: event.createdAt,
            });
        }

        return { batch, usageEvents, protocols };
    }

    function getInventoryUsageEvent(eventId) {
        const row = _get(`SELECT
                e.*, p.title AS protocol_title, p.status AS protocol_status,
                ex.title AS experiment_title
            FROM inventory_usage_events e
            LEFT JOIN protocols p ON p.id = e.protocol_id
            LEFT JOIN experiments ex ON ex.id = e.experiment_id
            WHERE e.id = $id`, { $id: eventId });
        return row ? mapInventoryUsageEvent(row) : null;
    }

    function getInventoryDashboard(daysAhead = 30) {
        const batches = listInventory({ includeArchived: false });
        const alerts = listInventoryAlerts(daysAhead);
        return {
            batches,
            alerts,
            summary: {
                totalBatches: batches.length,
                dna: batches.filter(item => item.stockType === 'dna').length,
                cells: batches.filter(item => item.stockType === 'cells').length,
                reagents: batches.filter(item => item.stockType === 'reagent').length,
                expiringSoon: alerts.filter(item => item.alert.severity === 'warning').length,
                expired: alerts.filter(item => item.alert.severity === 'expired').length,
                depleted: batches.filter(item => item.status === 'exhausted').length,
            },
        };
    }

    async function exportISATab(protocolId) {
        const protocol = getProtocol(protocolId);
        if (!protocol) throw new Error('No se encontró el protocolo solicitado para ISA-Tab.');

        const experiment = _get('SELECT * FROM experiments WHERE protocol_id = $pid ORDER BY updated_at DESC LIMIT 1', { $pid: protocolId });
        const partRows = _all('SELECT * FROM parts WHERE protocol_id = $pid ORDER BY name COLLATE NOCASE', { $pid: protocolId });
        const resultRows = _all('SELECT * FROM results WHERE protocol_id = $pid ORDER BY created_at', { $pid: protocolId });
        const measurementRows = _all('SELECT * FROM measurements WHERE protocol_id = $pid ORDER BY created_at', { $pid: protocolId });
        const noteRows = _all('SELECT * FROM notes WHERE protocol_id = $pid ORDER BY updated_at DESC', { $pid: protocolId });

        const safeName = safeFilename(protocol.title || protocol.id);
        const files = {
            [`i_${safeName}.txt`]: buildInvestigationFile(protocol, experiment, noteRows),
            [`s_${safeName}.txt`]: buildStudyFile(protocol, experiment, partRows),
            [`a_${safeName}.txt`]: buildAssayFile(protocol, experiment, resultRows, measurementRows),
        };

        const zip = new JSZip();
        Object.entries(files).forEach(([name, content]) => zip.file(name, content));
        const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
        return { fileName: `${safeName}_ISA-Tab.zip`, buffer, files };
    }

    function close() {
        try { _persist(); db.close(); } catch (_) {}
    }

    // ── Internal insert helpers ─────────────────────────────────────────
    function _insertExperiment(e) {
        _run(`INSERT INTO experiments (id,protocol_id,title,status,assay_type,organism,summary,created_at,updated_at,json_payload)
              VALUES ($id,$protocol_id,$title,$status,$assay_type,$organism,$summary,$created_at,$updated_at,$json_payload)`, {
            $id: e.id, $protocol_id: e.protocol_id, $title: e.title, $status: e.status,
            $assay_type: e.assay_type, $organism: e.organism, $summary: e.summary,
            $created_at: e.created_at, $updated_at: e.updated_at, $json_payload: e.json_payload,
        });
    }

    function _insertPart(p) {
        _run(`INSERT INTO parts (id,protocol_id,experiment_id,name,part_type,sequence,source_ref,metadata_json,created_at)
              VALUES ($id,$protocol_id,$experiment_id,$name,$part_type,$sequence,$source_ref,$metadata_json,$created_at)`, {
            $id: p.id, $protocol_id: p.protocol_id, $experiment_id: p.experiment_id, $name: p.name,
            $part_type: p.part_type, $sequence: p.sequence, $source_ref: p.source_ref,
            $metadata_json: p.metadata_json, $created_at: p.created_at,
        });
    }

    function _insertResult(r) {
        _run(`INSERT INTO results (id,protocol_id,experiment_id,name,result_type,summary,data_json,created_at)
              VALUES ($id,$protocol_id,$experiment_id,$name,$result_type,$summary,$data_json,$created_at)`, {
            $id: r.id, $protocol_id: r.protocol_id, $experiment_id: r.experiment_id, $name: r.name,
            $result_type: r.result_type, $summary: r.summary, $data_json: r.data_json,
            $created_at: r.created_at,
        });
    }

    function _insertMeasurement(m) {
        _run(`INSERT INTO measurements (id,protocol_id,experiment_id,result_id,analyte,value,unit,timepoint,metadata_json,created_at)
              VALUES ($id,$protocol_id,$experiment_id,$result_id,$analyte,$value,$unit,$timepoint,$metadata_json,$created_at)`, {
            $id: m.id, $protocol_id: m.protocol_id, $experiment_id: m.experiment_id,
            $result_id: m.result_id, $analyte: m.analyte, $value: m.value, $unit: m.unit,
            $timepoint: m.timepoint, $metadata_json: m.metadata_json, $created_at: m.created_at,
        });
    }

    function _insertNote(n) {
        _run(`INSERT INTO notes (id,protocol_id,experiment_id,title,body,note_type,author_name,created_at,updated_at)
              VALUES ($id,$protocol_id,$experiment_id,$title,$body,$note_type,$author_name,$created_at,$updated_at)`, {
            $id: n.id, $protocol_id: n.protocol_id, $experiment_id: n.experiment_id, $title: n.title,
            $body: n.body, $note_type: n.note_type, $author_name: n.author_name,
            $created_at: n.created_at, $updated_at: n.updated_at,
        });
    }

    function _indexEntity(entityType, entityId, protocolId, title, body, metadata) {
        _run(`INSERT INTO experimental_search (entity_type,entity_id,protocol_id,title,body,metadata)
              VALUES ($entity_type,$entity_id,$protocol_id,$title,$body,$metadata)`, {
            $entity_type: entityType, $entity_id: entityId, $protocol_id: protocolId,
            $title: String(title || ''), $body: String(body || ''), $metadata: String(metadata || ''),
        });
    }

    return {
        dbPath,
        upsertProtocol,
        getProtocol,
        listProtocols,
        deleteProtocol,
        upsertDesignReview,
        getDesignReview,
        listDesignReviews,
        deleteDesignReview,
        search,
        getStats,
        exportISATab,
        upsertInventoryBatch,
        getInventoryBatch,
        listInventory,
        listInventoryAlerts,
        recordInventoryUsage,
        getInventoryTraceability,
        getInventoryDashboard,
        close,
    };
}

function initSchema(db) {
    db.run(`CREATE TABLE IF NOT EXISTS protocols (
        id TEXT PRIMARY KEY, title TEXT NOT NULL, version TEXT NOT NULL,
        status TEXT NOT NULL, author_name TEXT, author_site_id TEXT,
        organism TEXT, project_code TEXT, biosafety_level INTEGER DEFAULT 1,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, json_payload TEXT NOT NULL
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS experiments (
        id TEXT PRIMARY KEY, protocol_id TEXT NOT NULL, title TEXT NOT NULL,
        status TEXT NOT NULL, assay_type TEXT, organism TEXT, summary TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, json_payload TEXT,
        FOREIGN KEY(protocol_id) REFERENCES protocols(id) ON DELETE CASCADE
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS parts (
        id TEXT PRIMARY KEY, protocol_id TEXT NOT NULL, experiment_id TEXT,
        name TEXT NOT NULL, part_type TEXT, sequence TEXT, source_ref TEXT,
        metadata_json TEXT, created_at TEXT NOT NULL,
        FOREIGN KEY(protocol_id) REFERENCES protocols(id) ON DELETE CASCADE,
        FOREIGN KEY(experiment_id) REFERENCES experiments(id) ON DELETE CASCADE
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS results (
        id TEXT PRIMARY KEY, protocol_id TEXT NOT NULL, experiment_id TEXT,
        name TEXT NOT NULL, result_type TEXT, summary TEXT, data_json TEXT,
        created_at TEXT NOT NULL,
        FOREIGN KEY(protocol_id) REFERENCES protocols(id) ON DELETE CASCADE,
        FOREIGN KEY(experiment_id) REFERENCES experiments(id) ON DELETE CASCADE
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS measurements (
        id TEXT PRIMARY KEY, protocol_id TEXT NOT NULL, experiment_id TEXT,
        result_id TEXT, analyte TEXT, value REAL, unit TEXT, timepoint TEXT,
        metadata_json TEXT, created_at TEXT NOT NULL,
        FOREIGN KEY(protocol_id) REFERENCES protocols(id) ON DELETE CASCADE,
        FOREIGN KEY(experiment_id) REFERENCES experiments(id) ON DELETE CASCADE,
        FOREIGN KEY(result_id) REFERENCES results(id) ON DELETE CASCADE
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY, protocol_id TEXT NOT NULL, experiment_id TEXT,
        title TEXT NOT NULL, body TEXT, note_type TEXT, author_name TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
        FOREIGN KEY(protocol_id) REFERENCES protocols(id) ON DELETE CASCADE,
        FOREIGN KEY(experiment_id) REFERENCES experiments(id) ON DELETE CASCADE
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS design_reviews (
        id TEXT PRIMARY KEY,
        linked_protocol_id TEXT,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        author_name TEXT,
        author_site_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        merged_at TEXT,
        json_payload TEXT NOT NULL
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS inventory_batches (
        id TEXT PRIMARY KEY,
        stock_type TEXT NOT NULL,
        name TEXT NOT NULL,
        batch_code TEXT NOT NULL,
        supplier TEXT,
        catalog_number TEXT,
        storage_location TEXT,
        storage_temperature_c REAL,
        concentration REAL,
        concentration_unit TEXT,
        quantity_initial REAL NOT NULL,
        quantity_available REAL NOT NULL,
        quantity_unit TEXT,
        expiry_date TEXT,
        opened_at TEXT,
        status TEXT NOT NULL,
        notes TEXT,
        supplier_batch_ref TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        metadata_json TEXT
    )`);
    db.run(`CREATE TABLE IF NOT EXISTS inventory_usage_events (
        id TEXT PRIMARY KEY,
        batch_id TEXT NOT NULL,
        protocol_id TEXT,
        experiment_id TEXT,
        event_type TEXT NOT NULL,
        quantity_value REAL NOT NULL,
        quantity_unit TEXT,
        aliquot_label TEXT,
        operator_name TEXT,
        notes TEXT,
        created_at TEXT NOT NULL,
        metadata_json TEXT,
        FOREIGN KEY(batch_id) REFERENCES inventory_batches(id) ON DELETE CASCADE,
        FOREIGN KEY(protocol_id) REFERENCES protocols(id) ON DELETE SET NULL
    )`);
    db.run(`CREATE VIRTUAL TABLE IF NOT EXISTS experimental_search USING fts4(
        entity_type, entity_id, protocol_id, title, body, metadata,
        notindexed=entity_type, notindexed=entity_id, notindexed=protocol_id
    )`);
    db.run('CREATE INDEX IF NOT EXISTS idx_experiments_protocol_id ON experiments(protocol_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_parts_protocol_id ON parts(protocol_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_results_protocol_id ON results(protocol_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_measurements_protocol_id ON measurements(protocol_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_notes_protocol_id ON notes(protocol_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_design_reviews_updated_at ON design_reviews(updated_at)');
    db.run('CREATE INDEX IF NOT EXISTS idx_design_reviews_linked_protocol_id ON design_reviews(linked_protocol_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_inventory_batches_updated_at ON inventory_batches(updated_at)');
    db.run('CREATE INDEX IF NOT EXISTS idx_inventory_batches_type_status ON inventory_batches(stock_type, status)');
    db.run('CREATE INDEX IF NOT EXISTS idx_inventory_usage_batch_id ON inventory_usage_events(batch_id)');
    db.run('CREATE INDEX IF NOT EXISTS idx_inventory_usage_protocol_id ON inventory_usage_events(protocol_id)');
}

function deriveExperiment(protocol) {
    const objective = getSectionContent(protocol, 'objective');
    const results = getSectionContent(protocol, 'results');
    return {
        id: `exp:${protocol.id}`,
        protocol_id: protocol.id,
        title: protocol.title,
        status: protocol.status || 'draft',
        assay_type: inferAssayType(protocol),
        organism: protocol.metadata?.organism || '',
        summary: [objective, results].filter(Boolean).join('\n\n').slice(0, 4000),
        created_at: protocol.metadata?.created_at || new Date().toISOString(),
        updated_at: protocol.metadata?.updated_at || new Date().toISOString(),
        json_payload: JSON.stringify({
            title: protocol.title,
            tags: protocol.metadata?.tags || [],
            lab_name: protocol.metadata?.lab_name || '',
            biosafety_level: protocol.metadata?.biosafety_level || 1,
        }),
    };
}

function deriveParts(protocol, experimentId) {
    const entries = [];
    const seen = new Set();
    const sources = [];
    (protocol.sections || []).forEach(section => sources.push(section.content || ''));
    (protocol.notebook?.cells || []).forEach(cell => sources.push(cell.source || ''));
    const regex = /\b(promoter|rbs|gene|cds|terminator|reporter|plasmid|origin)\s*:\s*([^\s,;]+)/gi;

    sources.forEach(source => {
        let match;
        while ((match = regex.exec(source))) {
            const partType = match[1].toLowerCase();
            const name = match[2].trim();
            const key = `${partType}:${name}`;
            if (seen.has(key)) continue;
            seen.add(key);
            entries.push({
                id: `part:${protocol.id}:${entries.length + 1}`,
                protocol_id: protocol.id,
                experiment_id: experimentId,
                name,
                part_type: partType,
                sequence: '',
                source_ref: 'bioscript',
                metadata_json: JSON.stringify({ source: 'derived-from-protocol' }),
                created_at: protocol.metadata?.updated_at || new Date().toISOString(),
            });
        }
    });

    return entries;
}

function deriveResults(protocol, experimentId) {
    const results = [];
    const timestamp = protocol.metadata?.updated_at || new Date().toISOString();
    const sectionTypes = ['results', 'analysis'];

    sectionTypes.forEach(type => {
        const text = getSectionContent(protocol, type);
        if (!text) return;
        results.push({
            id: `result:${protocol.id}:${results.length + 1}`,
            protocol_id: protocol.id,
            experiment_id: experimentId,
            name: type === 'results' ? 'Section Results' : 'Section Analysis',
            result_type: type,
            summary: text.slice(0, 8000),
            data_json: JSON.stringify({ source: 'section', sectionType: type }),
            created_at: timestamp,
        });
    });

    (protocol.notebook?.cells || []).forEach(cell => {
        if (cell.output == null || cell.output === '') return;
        const outputText = typeof cell.output === 'string' ? cell.output : JSON.stringify(cell.output);
        results.push({
            id: `result:${protocol.id}:${results.length + 1}`,
            protocol_id: protocol.id,
            experiment_id: experimentId,
            name: cell.title || `Notebook cell ${results.length + 1}`,
            result_type: cell.type || 'notebook',
            summary: outputText.slice(0, 8000),
            data_json: JSON.stringify({ source: 'notebook', cellId: cell.id, executionCount: cell.executionCount || null }),
            created_at: cell.updated_at || timestamp,
        });
    });

    return results;
}

function deriveMeasurements(protocol, experimentId, results) {
    const measurements = [];
    const measurementRe = /(?:^|\b)([A-Za-z][A-Za-z0-9 _/-]{0,32})?\s*[:=]?\s*([<>]?\d+(?:\.\d+)?)\s*(OD600|RFU|%|bp|kb|CFU\/mL|cells\/mL|ng\/uL|ng\/µL|ug\/mL|µg\/mL|mg\/mL|uM|µM|mM|nM|h|min|s)\b/gi;

    results.forEach(result => {
        let match;
        while ((match = measurementRe.exec(result.summary || ''))) {
            measurements.push({
                id: `measurement:${protocol.id}:${measurements.length + 1}`,
                protocol_id: protocol.id,
                experiment_id: experimentId,
                result_id: result.id,
                analyte: (match[1] || 'measurement').trim(),
                value: parseFloat(String(match[2]).replace(/[<>]/g, '')),
                unit: match[3],
                timepoint: '',
                metadata_json: JSON.stringify({ sourceResult: result.name }),
                created_at: result.created_at,
            });
        }
    });

    return measurements;
}

function deriveNotes(protocol, experimentId) {
    const notes = [];
    const timestamp = protocol.metadata?.updated_at || new Date().toISOString();

    (protocol.sections || []).forEach(section => {
        if (!section.content) return;
        if (!['observations', 'references', 'materials', 'safety'].includes(section.type)) return;
        notes.push({
            id: `note:${protocol.id}:${notes.length + 1}`,
            protocol_id: protocol.id,
            experiment_id: experimentId,
            title: section.title,
            body: section.content.slice(0, 12000),
            note_type: section.type,
            author_name: protocol.author?.name || 'Unknown',
            created_at: timestamp,
            updated_at: section.updated_at || timestamp,
        });
    });

    (protocol.notebook?.cells || []).forEach(cell => {
        if (cell.type !== 'markdown' || !cell.source) return;
        notes.push({
            id: `note:${protocol.id}:${notes.length + 1}`,
            protocol_id: protocol.id,
            experiment_id: experimentId,
            title: cell.title || 'Notebook note',
            body: cell.source.slice(0, 12000),
            note_type: 'notebook',
            author_name: protocol.author?.name || 'Unknown',
            created_at: cell.updated_at || timestamp,
            updated_at: cell.updated_at || timestamp,
        });
    });

    return notes;
}

function inferAssayType(protocol) {
    const tags = (protocol.metadata?.tags || []).join(' ').toLowerCase();
    const text = `${protocol.title} ${tags} ${getSectionContent(protocol, 'procedure')}`.toLowerCase();
    if (text.includes('crispr')) return 'genome-editing';
    if (text.includes('pcr')) return 'pcr';
    if (text.includes('transformation')) return 'transformation';
    if (text.includes('simulation')) return 'simulation';
    return 'synthetic-biology';
}

function buildProtocolSearchBody(protocol) {
    const sections = (protocol.sections || []).map(section => `${section.title}\n${section.content || ''}`).join('\n\n');
    const notebook = (protocol.notebook?.cells || []).map(cell => `${cell.title || ''}\n${cell.source || ''}\n${cell.output || ''}`).join('\n\n');
    return `${sections}\n\n${notebook}`.slice(0, 50000);
}

function buildDesignReviewSearchBody(review) {
    return [
        review.title,
        review.description,
        review.status,
        review.author?.name,
        review.base_design?.name,
        review.head_design?.name,
        review.base_design?.sequence,
        review.head_design?.sequence,
        (review.labels || []).join(' '),
        (review.comments || []).map(comment => comment.body || '').join(' '),
        (review.reviewers || []).map(reviewer => `${reviewer.user?.name || ''} ${reviewer.role || ''} ${reviewer.status || ''}`).join(' '),
        (review.checks || []).map(check => `${check.name || ''} ${check.status || ''} ${check.description || ''}`).join(' '),
    ].filter(Boolean).join('\n');
}

function getSectionContent(protocol, type) {
    return (protocol.sections || []).filter(section => section.type === type).map(section => section.content || '').join('\n\n').trim();
}

function safeFilename(value) {
    return String(value || 'synbio-experiment').replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 80);
}

function buildInvestigationFile(protocol, experiment, notes) {
    const objective = getSectionContent(protocol, 'objective');
    const references = notes.filter(note => note.note_type === 'references').map(note => note.body).join(' | ');
    return [
        'Investigation Identifier\tInvestigation Title\tInvestigation Description\tInvestigation Submission Date\tInvestigation Public Release Date\tInvestigation Contacts\tInvestigation Publications',
        [
            protocol.id,
            sanitizeTSV(protocol.title),
            sanitizeTSV(objective || experiment?.summary || ''),
            protocol.metadata?.created_at || '',
            protocol.metadata?.updated_at || '',
            sanitizeTSV(protocol.author?.name || ''),
            sanitizeTSV(references),
        ].join('\t'),
    ].join('\n');
}

function buildStudyFile(protocol, experiment, parts) {
    const assayProtocol = sanitizeTSV(getSectionContent(protocol, 'procedure'));
    const partNames = parts.map(part => `${part.name} (${part.part_type})`).join('; ');
    return [
        'Source Name\tSample Name\tProtocol REF\tCharacteristic[organism]\tCharacteristic[biosafety_level]\tComment[Parts]\tStudy Assay Measurement Type\tStudy Assay Technology Type',
        [
            sanitizeTSV(protocol.author?.name || 'Local User'),
            sanitizeTSV(experiment?.title || protocol.title),
            assayProtocol,
            sanitizeTSV(protocol.metadata?.organism || ''),
            String(protocol.metadata?.biosafety_level || 1),
            sanitizeTSV(partNames),
            sanitizeTSV(experiment?.assay_type || 'synthetic-biology'),
            'nucleic acid engineering',
        ].join('\t'),
    ].join('\n');
}

function buildAssayFile(protocol, experiment, results, measurements) {
    const rows = [];
    if (measurements.length) {
        measurements.forEach(measurement => {
            rows.push([
                sanitizeTSV(experiment?.title || protocol.title),
                sanitizeTSV(measurement.analyte || 'measurement'),
                sanitizeTSV(String(measurement.value ?? '')),
                sanitizeTSV(measurement.unit || ''),
                sanitizeTSV(measurement.timepoint || ''),
                sanitizeTSV(results.find(result => result.id === measurement.result_id)?.name || ''),
            ].join('\t'));
        });
    } else {
        results.forEach(result => {
            rows.push([
                sanitizeTSV(experiment?.title || protocol.title),
                sanitizeTSV(result.name),
                '',
                '',
                '',
                sanitizeTSV(result.summary.slice(0, 240)),
            ].join('\t'));
        });
    }

    return [
        'Sample Name\tAssay Name\tRaw Value\tUnit\tTime Point\tComment[Result Summary]',
        ...rows,
    ].join('\n');
}

function sanitizeTSV(value) {
    return String(value || '').replace(/[\t\r\n]+/g, ' ').trim();
}

function mapInventoryBatch(row) {
    const metadata = parseJsonObject(row.metadata_json);
    const batch = {
        id: row.id,
        stockType: String(row.stock_type || '').toLowerCase(),
        name: row.name,
        batchCode: row.batch_code,
        supplier: row.supplier || metadata.supplier || '',
        catalogNumber: row.catalog_number || metadata.catalogNumber || '',
        storageLocation: row.storage_location || metadata.storageLocation || '',
        storageTemperatureC: row.storage_temperature_c == null ? null : Number(row.storage_temperature_c),
        concentration: row.concentration == null ? null : Number(row.concentration),
        concentrationUnit: row.concentration_unit || '',
        quantityInitial: Number(row.quantity_initial || 0),
        quantityAvailable: Number(row.quantity_available || 0),
        quantityUnit: row.quantity_unit || '',
        expiryDate: row.expiry_date || '',
        openedAt: row.opened_at || metadata.openedAt || '',
        status: row.status || 'active',
        notes: row.notes || metadata.notes || '',
        supplierBatchRef: row.supplier_batch_ref || metadata.supplierBatchRef || '',
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        metadata,
    };
    batch.alert = buildInventoryAlert(batch);
    return batch;
}

function mapInventoryUsageEvent(row) {
    const metadata = parseJsonObject(row.metadata_json);
    return {
        id: row.id,
        batchId: row.batch_id,
        protocolId: row.protocol_id || '',
        protocolTitle: row.protocol_title || metadata.protocolTitle || '',
        protocolStatus: row.protocol_status || '',
        protocolTitleSnapshot: metadata.protocolTitle || '',
        experimentId: row.experiment_id || '',
        experimentTitle: row.experiment_title || metadata.experimentTitle || '',
        eventType: row.event_type,
        quantityValue: Number(row.quantity_value || 0),
        quantityUnit: row.quantity_unit || '',
        aliquotLabel: row.aliquot_label || metadata.aliquotLabel || '',
        operatorName: row.operator_name || '',
        notes: row.notes || '',
        createdAt: row.created_at,
        metadata,
    };
}

function buildInventoryAlert(batch) {
    const today = new Date();
    const expiryDate = batch.expiryDate ? new Date(batch.expiryDate) : null;
    let daysToExpiry = null;
    if (expiryDate && !Number.isNaN(expiryDate.getTime())) {
        daysToExpiry = Math.ceil((expiryDate.getTime() - today.getTime()) / 86400000);
    }

    if (batch.status === 'discarded' || batch.status === 'archived') {
        return { severity: 'ok', label: 'Archivado', daysToExpiry };
    }
    if (batch.quantityAvailable <= 0) {
        return { severity: 'critical', label: 'Stock agotado', daysToExpiry };
    }
    if (daysToExpiry != null && daysToExpiry < 0) {
        return { severity: 'expired', label: 'Caducado', daysToExpiry };
    }
    if (daysToExpiry != null && daysToExpiry <= 30) {
        return { severity: 'warning', label: `Caduca en ${daysToExpiry} día(s)`, daysToExpiry };
    }
    return { severity: 'ok', label: 'Stock correcto', daysToExpiry };
}

function deriveInventoryStatus({ requestedStatus, quantityAvailable, expiryDate }) {
    const normalized = String(requestedStatus || 'active').toLowerCase();
    if (['discarded', 'archived'].includes(normalized)) return normalized;
    if (quantityAvailable <= 0) return 'exhausted';
    if (expiryDate) {
        const expiry = new Date(expiryDate);
        if (!Number.isNaN(expiry.getTime()) && expiry.getTime() < Date.now()) {
            return 'expired';
        }
    }
    return 'active';
}

function normalizeStockType(value) {
    const normalized = String(value || '').trim().toLowerCase();
    if (['dna', 'cells', 'reagent'].includes(normalized)) return normalized;
    throw new Error('Tipo de stock inválido. Usa dna, cells o reagent.');
}

function normalizeDateInput(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    const parsed = new Date(text);
    if (Number.isNaN(parsed.getTime())) throw new Error(`Fecha inválida: ${text}`);
    return parsed.toISOString();
}

function toFiniteNumber(value, label) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) throw new Error(`Valor numérico inválido para ${label}.`);
    return parsed;
}

function nullableFiniteNumber(value) {
    if (value == null || value === '') return null;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) throw new Error('Valor numérico inválido.');
    return parsed;
}

function nullableText(value) {
    const text = String(value || '').trim();
    return text || null;
}

function parseJsonObject(value) {
    if (!value) return {};
    try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
        return {};
    }
}

function randomId(prefix) {
    return `${prefix}:${Date.now().toString(36)}:${Math.random().toString(36).slice(2, 10)}`;
}

module.exports = {
    createExperimentalDataStore,
};