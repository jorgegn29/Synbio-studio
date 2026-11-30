/* SynBio Studio - National Translational Atlas catalog data */
(function () {
  'use strict';

  const contexts = [
    { id: 'genetics', label: 'Genotype-first', modality: 'Genetica humana', dataset: 'public-omics', evidenceDepth: 'systematic', regulation: 'clinical-research', scoreShift: 7, modelShift: 1, biomarkerShift: 3, simulationShift: 5 },
    { id: 'single-cell', label: 'Single-cell / spatial', modality: 'Atlas celular', dataset: 'public-omics', evidenceDepth: 'systematic', regulation: 'clinical-research', scoreShift: 5, modelShift: 6, biomarkerShift: 4, simulationShift: 7 },
    { id: 'organoid-chip', label: 'Organoide / organ-on-chip', modality: 'Modelo humano avanzado', dataset: 'internal-screen', evidenceDepth: 'balanced', regulation: 'clinical-research', scoreShift: 4, modelShift: 9, biomarkerShift: 2, simulationShift: 5 },
    { id: 'biomarker-first', label: 'Biomarker-first', modality: 'Readout cuantitativo', dataset: 'patient-cohort', evidenceDepth: 'balanced', regulation: 'diagnostic', scoreShift: 5, modelShift: 2, biomarkerShift: 9, simulationShift: 4 },
    { id: 'digital-pathology', label: 'Imagen / patologia digital', modality: 'Imagen computacional', dataset: 'patient-cohort', evidenceDepth: 'balanced', regulation: 'diagnostic', scoreShift: 3, modelShift: 4, biomarkerShift: 7, simulationShift: 8 },
    { id: 'longitudinal-omics', label: 'Multi-omica longitudinal', modality: 'Cohorte longitudinal', dataset: 'patient-cohort', evidenceDepth: 'systematic', regulation: 'clinical-research', scoreShift: 6, modelShift: 3, biomarkerShift: 6, simulationShift: 7 },
    { id: 'ai-causal', label: 'IA causal / gemelo digital', modality: 'Modelado causal', dataset: 'public-omics', evidenceDepth: 'systematic', regulation: 'basic-research', scoreShift: 4, modelShift: 3, biomarkerShift: 4, simulationShift: 11 },
    { id: 'precision-program', label: 'Programa de precision', modality: 'Cartera traslacional', dataset: 'patient-cohort', evidenceDepth: 'systematic', regulation: 'clinical-research', scoreShift: 8, modelShift: 5, biomarkerShift: 5, simulationShift: 6 }
  ];

  const groups = [
    {
      family: 'Neurodegeneracion', short: 'Neuro', rows: [
        ['alz-amyloid-vascular', 'Alzheimer temprano', 'APP / APOE / unidad neurovascular', 'pTau217 / Abeta42-40 / GFAP', 'cohorte plasma-LCR, iPSC neuronal y organoide cortical', 'amiloide, tau, neuroinflamacion y barrera neurovascular', 'deteccion temprana y modificacion de enfermedad', 84],
        ['alz-tau-propagation', 'Tauopatia progresiva', 'MAPT / tau seeding', 'pTau181 / pTau231 / NfL', 'organoide cortical y microfluido neuronal', 'propagacion tau, microtubulos y proteostasis', 'bloquear progresion molecular medible', 78],
        ['parkinson-lrrk2-gba', 'Parkinson molecular', 'LRRK2 / GBA1 / lisosoma', 'pRab10 / alfa-sinucleina / NfL', 'neuronas dopaminergicas iPSC y organoide de mesencefalo', 'trafico vesicular, lisosoma y mitofagia', 'estratificacion por quinasa y lisosoma', 82],
        ['synucleinopathy-prodromal', 'Sinucleinopatia prodromica', 'SNCA / glucocerebrosidasa', 'alfa-sinucleina seed / REM sleep markers', 'cohorte prodromica, neuronas iPSC y olfactory organoid', 'proteostasis, seed spreading y neuroinflamacion', 'biomarcador temprano de conversion', 75],
        ['als-rna-proteostasis', 'ELA / ALS molecular', 'TDP-43 / C9orf72 / STMN2', 'NfL / TDP-43 / firma RNA', 'motoneuronas iPSC y co-cultivo glia-neurona', 'RNA binding, proteostasis y neuroinflamacion', 'rescatar homeostasis neuronal por subtipo', 81],
        ['huntington-somatic-instability', 'Huntington', 'HTT / inestabilidad somatica CAG', 'mHTT / NfL / expansion CAG somatica', 'neuronas estriatales iPSC y cohorte longitudinal', 'expansion CAG, proteostasis y dano estriatal', 'modulacion HTT y progresion longitudinal', 86],
        ['ftd-progranulin', 'Demencia frontotemporal', 'GRN / TREM2 / C9orf72', 'progranulina / NfL / firma microglial', 'organoide frontotemporal y microglia iPSC', 'lisosoma, microglia y neurodegeneracion cortical', 'subtipado genetico y rescate de progranulina', 77],
        ['lew-body-cholinergic', 'Demencia con cuerpos de Lewy', 'SNCA / CHRNA7 / neuroinflamacion', 'alpha-syn seed / NfL / PET colinergico', 'cohorte multimodal y neuronas corticales iPSC', 'sinucleina, red colinergica y neuroinmunidad', 'separar fenotipo cognitivo y motor', 72],
        ['psp-tau-astrocyte', 'Paralisis supranuclear progresiva', 'MAPT / astroglia reactiva', 'NfL / GFAP / tau PET', 'organoide glial-neuronal y cohorte imaging', 'tauopatia 4R, astroglia y circuitos motores', 'readout diferencial de tau 4R', 70],
        ['msa-oligodendroglia', 'Atrofia multisistemica', 'SNCA / oligodendroglia', 'alpha-syn seed / NfL / autonomic score', 'oligodendrocitos iPSC y cohorte autonomica', 'inclusion glial, sinucleina y disautonomia', 'modelo glial humano de progresion', 69]
      ]
    },
    {
      family: 'Neurodesarrollo y psiquiatria', short: 'Neuropsiq', rows: [
        ['schizophrenia-c4-pruning', 'Esquizofrenia', 'C4A / poda sinaptica', 'C4A expression / conectividad / firma sinaptica', 'organoide cortical y neuronas iPSC', 'complemento, poda sinaptica y neurodesarrollo', 'causalidad desde riesgo genetico a circuito', 68],
        ['autism-synaptic-balance', 'Trastorno del espectro autista', 'SHANK3 / SCN2A / equilibrio E-I', 'firma sinaptica / EEG / transcriptomica neuronal', 'organoide cortical y neuronas excitatorias-inhibitorias', 'sinapsis, excitabilidad y neurodesarrollo', 'subtipos moleculares accionables', 67],
        ['adhd-dopamine-networks', 'TDAH', 'DAT1 / DRD4 / redes dopaminergicas', 'atencion digital / dopamine metabolites', 'cohorte digital y neuronas dopaminergicas iPSC', 'dopamina, circuitos frontoestriatales y atencion', 'biomarcadores digitales de respuesta', 60],
        ['bipolar-calcium-clock', 'Trastorno bipolar', 'CACNA1C / reloj circadiano', 'actigrafia / firma circadiana / calcio neuronal', 'neuronas iPSC y cohorte longitudinal digital', 'canales de calcio, ritmo circadiano y plasticidad', 'estratificacion de episodios y respuesta', 63],
        ['major-depression-inflammation', 'Depresion resistente', 'inflamacion / eje HPA / BDNF', 'CRP / cortisol / firma inflamatoria', 'cohorte longitudinal y organoide neuronal-inmune', 'neuroinmunidad, stress y plasticidad', 'subfenotipo inflamatorio tratable', 62],
        ['ptsd-fear-memory', 'TEPT / PTSD', 'FKBP5 / memoria de miedo', 'cortisol / conectividad amigdala / methylation', 'cohorte trauma y neuronas iPSC', 'stress, epigenetica y memoria emocional', 'biomarcador de resiliencia y recaida', 58],
        ['epilepsy-channelopathy', 'Epilepsia genetica', 'SCN1A / KCNQ2 / GABA', 'EEG digital / excitabilidad / crisis', 'organoide cortical y neuronas iPSC', 'canales ionicos, red excitatoria-inhibitoria y crisis', 'genotype-first para excitabilidad', 79],
        ['migraine-cgrp-network', 'Migrana cronica', 'CGRP / PACAP / trigeminal', 'dias de dolor / CGRP / digital phenotype', 'cohorte digital y modelo trigeminal humano', 'neuropeptidos, vasoactividad y sensibilidad trigeminal', 'respuesta biomarcador-first', 66]
      ]
    },
    {
      family: 'Oncologia solida', short: 'Onco', rows: [
        ['lung-kras-g12c', 'Cancer pulmonar KRAS', 'KRAS G12C / SHP2 / MAPK', 'KRAS ctDNA / pERK / resistencia', 'organoide tumoral y cohorte ctDNA', 'driver MAPK, bypass RTK y resistencia adaptativa', 'priorizar combinaciones y MRD', 88],
        ['lung-egfr-resistance', 'Cancer pulmonar EGFR', 'EGFR / MET / HER3', 'EGFR ctDNA / MET amp / pERK', 'organoide pulmonar y lineas isogenicas', 'RTK, PI3K-MAPK y escape clonal', 'resistencia molecular y seleccion de linea', 86],
        ['breast-her2-low', 'Cancer de mama HER2-low', 'ERBB2 / ESR1 / ADC response', 'HER2 IHC-low / ESR1 ctDNA / TILs', 'organoide tumoral y patologia digital', 'RTK, receptor hormonal y microambiente inmune', 'companion diagnostic de baja expresion', 82],
        ['breast-triple-negative', 'Mama triple negativo', 'BRCA1/2 / immune TME / Trop2', 'HRD score / TILs / ctDNA', 'organoide y co-cultivo inmune', 'reparacion DNA, inflamacion tumoral y ADC', 'estratificacion HRD-inmune', 84],
        ['colorectal-msi-wnt', 'Cancer colorrectal MSI/WNT', 'MMR / WNT / TGF beta exclusion', 'MSI / TMB / ctDNA / APC', 'organoide colorrectal y cohorte multiomica', 'WNT, reparacion mismatch e inmunidad tumoral', 'separar MSI, MSS y exclusion inmune', 83],
        ['pancreas-kras-stroma', 'Cancer de pancreas', 'KRAS G12D / CAF / TGF beta', 'KRAS ctDNA / CA19-9 / firma estromal', 'organoide pancreatico y co-cultivo estroma-tumor', 'driver KRAS, desmoplasia y inmunosupresion', 'ventana temprana y modelo con estroma', 81],
        ['glioblastoma-egfrviii', 'Glioblastoma', 'EGFRvIII / PDGFRA / mesenchymal switch', 'EGFRvIII / MGMT / perfusion MRI', 'organoide cerebral tumoral y cohorte imaging', 'RTK, plasticidad tumoral y barrera cerebral', 'resistencia y heterogeneidad intratumoral', 76],
        ['melanoma-braf-immune', 'Melanoma', 'BRAF / antigen presentation / T cell exhaustion', 'BRAF V600 / T cell inflamed signature / ctDNA', 'organoide y co-cultivo inmune', 'MAPK, presentacion antigenica y escape inmune', 'durabilidad de respuesta y escape', 85],
        ['ovarian-hrd-brca', 'Cancer de ovario HRD', 'BRCA1/2 / RAD51 / replication stress', 'HRD score / RAD51 foci / CA125', 'organoide ovarico y cohorte genomica', 'reparacion homologa, replicacion y resistencia PARP', 'funcionalidad real de reparacion DNA', 86],
        ['prostate-ar-psma', 'Cancer de prostata avanzado', 'AR / PSMA / DNA repair', 'PSA / PSMA imaging / ctDNA DDR', 'organoide prostático y cohorte imaging', 'receptor androgenico, reparacion DNA y plasticidad', 'teranostico y resistencia endocrina', 82],
        ['renal-ccrcc-hif', 'Carcinoma renal celulas claras', 'VHL / HIF2A / angiogenesis', 'HIF signature / CAIX / imaging vascular', 'organoide renal tumoral y cohorte multiomica', 'hipoxia, angiogenesis e inmunidad tumoral', 'seleccion HIF-inmune', 80],
        ['liver-hcc-immune', 'Hepatocarcinoma', 'TERT / beta-catenin / immune exclusion', 'AFP / ctDNA / WNT immune-excluded signature', 'organoide hepatico y cohorte cirrosis-HCC', 'inflamacion hepatica, WNT y escape inmune', 'deteccion temprana y respuesta inmune', 78],
        ['bladder-fgfr3', 'Cancer de vejiga FGFR', 'FGFR3 / ERBB2 / immune contexture', 'FGFR3 mutation / ctDNA / PD-L1', 'organoide urotelial y patologia digital', 'RTK, diferenciacion urotelial e inmunidad', 'estratificacion FGFR-inmune', 77],
        ['sarcoma-fusion', 'Sarcomas de fusion', 'EWSR1 / SS18 / fusion programs', 'fusion RNA / methylation / ctDNA', 'organoide mesenquimal y transcriptomica espacial', 'fusion oncogenica, epigenetica y diferenciacion', 'diagnostico molecular y vulnerabilidades', 74]
      ]
    },
    {
      family: 'Hemato-oncologia', short: 'HemOnco', rows: [
        ['aml-clonal', 'Leucemia mieloide aguda', 'FLT3 / IDH1-2 / NPM1', 'MRD NGS / blast count / IDH metabolite', 'cohorte hematologica y cultivo primario', 'evolucion clonal, diferenciacion y metabolismo', 'MRD y vulnerabilidad clonal', 87],
        ['all-bcell', 'Leucemia linfoblastica B', 'CD19 / CD22 / IKZF1', 'MRD flow / fusion RNA / B cell markers', 'cohorte pediatrica y modelo ex vivo', 'linaje B, fusion oncogenica y recaida', 'estratificacion MRD-first', 84],
        ['cll-btk', 'Leucemia linfocitica cronica', 'BTK / BCL2 / TP53', 'IGHV / TP53 / MRD', 'PBMC malignas y cohorte longitudinal', 'BCR signaling, apoptosis y escape clonal', 'resistencia BTK-BCL2', 82],
        ['multiple-myeloma-bcma', 'Mieloma multiple', 'BCMA / cereblon / plasma cell niche', 'M protein / MRD / BCMA soluble', 'organoide medular y cohorte proteomica', 'plasmacito, nicho medular e inmunidad', 'respuesta profunda y recaida', 83],
        ['lymphoma-dlbcl', 'Linfoma B difuso', 'BCL2 / MYC / CD79B', 'ctDNA / cell-of-origin / LDH', 'cohorte ctDNA y organoide linfoide', 'BCR, apoptosis y microambiente', 'subtipo molecular y combinacion', 81],
        ['mpn-jak2', 'Neoplasias mieloproliferativas', 'JAK2 V617F / CALR / MPL', 'allele burden / fibrosis markers / blood counts', 'celulas hematopoyeticas primarias y cohorte', 'JAK-STAT, inflamacion y fibrosis medular', 'progresion y carga clonal', 79],
        ['cart-toxicity', 'Toxicidad de terapias celulares', 'IL6 / ICANS / endothelial activation', 'CRS score / ferritin / neurotox markers', 'cohorte real-world y sistema inmune ex vivo', 'activacion inmune, endotelio y neurotoxicidad', 'prediccion de seguridad traslacional', 76]
      ]
    },
    {
      family: 'Cardiovascular', short: 'Cardio', rows: [
        ['atherosclerosis-pcsk9', 'Aterosclerosis', 'PCSK9 / LDLR / IL1 beta', 'LDL-C / ApoB / hsCRP / placa imaging', 'cohorte CV y hepatocito-endotelio', 'lipidos, inflamacion vascular y placa', 'genetica mendeliana y riesgo residual', 88],
        ['heart-failure-hfpef', 'Insuficiencia cardiaca HFpEF', 'NPPA / fibrosis / inflamacion metabolica', 'NT-proBNP / troponina / collagen turnover', 'cardiomiocitos iPSC y organ-on-chip cardiaco', 'estrés miocardico, fibrosis y metabolismo', 'subfenotipos inflamatorio-metabolicos', 75],
        ['dilated-cardiomyopathy', 'Miocardiopatia dilatada', 'TTN / LMNA / proteostasis cardiaca', 'troponina / MRI fibrosis / genetic risk', 'cardiomiocitos iPSC y cohorte familiar', 'sarcomero, nuclear envelope y remodelado', 'genotype-first y riesgo arritmico', 79],
        ['hypertrophic-cardiomyopathy', 'Miocardiopatia hipertrofica', 'MYH7 / MYBPC3 / sarcomero', 'wall thickness / troponina / sarcomere contractility', 'cardiomiocitos iPSC y organoide cardiaco', 'sarcomero, calcio y remodelado hipertrofico', 'corregir causalidad sarcomerica', 82],
        ['atrial-fibrillation', 'Fibrilacion auricular', 'PITX2 / ion channels / fibrosis atrial', 'ECG digital / fibrosis MRI / PRS', 'cohorte wearable y cardiomiocitos auriculares', 'electrofisiologia, fibrosis y inflamacion', 'prediccion de recurrencia y subtipos', 70],
        ['pulmonary-hypertension', 'Hipertension pulmonar', 'BMPR2 / endothelin / vascular remodeling', 'NT-proBNP / hemodinamica / vascular imaging', 'endotelio pulmonar iPSC y organ-on-chip vascular', 'remodelado vascular, BMP y vasoconstriccion', 'biomarcador de progresion vascular', 76],
        ['stroke-neurovascular', 'Ictus isquemico', 'thrombosis / neurovascular unit / inflammation', 'D-dimer / imaging penumbra / NfL', 'cohorte aguda y modelo neurovascular humano', 'trombosis, endotelio y dano neuronal', 'ventana de intervencion y recuperacion', 72],
        ['cardio-oncology', 'Cardiotoxicidad oncologica', 'TOP2B / mitochondrial stress / troponin', 'troponina / GLS echo / mitochondrial signature', 'cardiomiocitos iPSC y cohorte oncologica', 'estres mitocondrial, dano DNA y contractilidad', 'prevencion personalizada de toxicidad', 74]
      ]
    },
    {
      family: 'Metabolico y endocrino', short: 'Metab', rows: [
        ['t2d-beta-cell', 'Diabetes tipo 2', 'GLP1R / beta-cell stress / insulin axis', 'HbA1c / C-peptide / CGM', 'islotes iPSC y cohorte metabolica', 'secrecion insulina, incretinas y resistencia periferica', 'subtipos beta-pancreaticos y respuesta', 83],
        ['obesity-mc4r', 'Obesidad', 'MC4R / LEPR / satiety circuits', 'BMI trajectory / leptin / energy expenditure', 'neuronas hipotalamicas iPSC y cohorte digital', 'melanocortina, saciedad y metabolismo energetico', 'genetica y fenotipo digital', 76],
        ['mash-fibrosis', 'MASH / NASH con fibrosis', 'PNPLA3 / FGF21 / stellate cells', 'ALT-AST / ELF / liver fat MRI', 'organoide hepatico y co-cultivo estrellado', 'lipotoxicidad, inflamacion y fibrosis hepatica', 'separar actividad metabolica y fibrosis', 78],
        ['dyslipidemia-lpa', 'Lipoproteina(a) elevada', 'LPA / APO(a)', 'Lp(a) / ApoB / plaque imaging', 'cohorte lipidomica y hepatocito humano', 'metabolismo lipoproteico y riesgo vascular', 'genotype-first de riesgo residual', 86],
        ['t1d-autoimmune-beta', 'Diabetes tipo 1', 'HLA / beta-cell autoimmunity / Treg', 'autoanticuerpos / C-peptide / T cell markers', 'islote humano y sistema inmune ex vivo', 'autoinmunidad beta-pancreatica y tolerancia', 'ventana de preservacion beta', 80],
        ['thyroid-autoimmune', 'Tiroiditis autoinmune', 'TSHR / TPO / B cell axis', 'TSH / anti-TPO / ultrasound texture', 'cohorte endocrina y organoide tiroideo', 'autoanticuerpos, epitelio tiroideo y B cells', 'subtipos de autoinmunidad tiroidea', 66],
        ['pcos-metabolic', 'Sindrome de ovario poliquistico', 'androgen axis / insulin resistance', 'AMH / androgenos / CGM / ovulation score', 'organoide ovarico y cohorte metabolica', 'androgenos, metabolismo y foliculogenesis', 'fenotipos endocrino-metabolicos', 68],
        ['adrenal-cortisol', 'Disfuncion adrenal / cortisol', 'HPA axis / NR3C1', 'cortisol diurno / ACTH / methylation', 'cohorte endocrina y organoide adrenal', 'stress hormonal, receptor glucocorticoide y metabolismo', 'readout longitudinal de eje HPA', 60]
      ]
    },
    {
      family: 'Renal y urologia', short: 'Renal', rows: [
        ['ckd-fibrosis', 'Enfermedad renal cronica', 'KIM-1 / TGF beta / SGLT2 axis', 'eGFR slope / KIM-1 / albuminuria', 'organoide renal y cohorte longitudinal', 'dano tubular, fibrosis e inflamacion renal', 'progresion y reversibilidad tubular', 76],
        ['iga-nephropathy', 'Nefropatia IgA', 'BAFF / APRIL / complement', 'Gd-IgA1 / proteinuria / complement markers', 'organoide renal y cohorte biopsia', 'inmunidad mucosa, complemento y glomerulo', 'biomarcador de progresion glomerular', 73],
        ['lupus-nephritis', 'Nefritis lupica', 'IFN-I / complement / immune complex', 'proteinuria / complement / urinary MCP1', 'cohorte renal-inmune y organ-on-chip glomerular', 'autoinmunidad, complejo inmune y dano renal', 'subtipado histologico-molecular', 75],
        ['diabetic-kidney', 'Nefropatia diabetica', 'SGLT2 / AGE / inflammation', 'UACR / eGFR slope / tubular markers', 'organoide renal y cohorte metabolica', 'metabolismo, hemodinamica y fibrosis renal', 'respuesta temprana a proteccion renal', 78],
        ['polycystic-kidney', 'Rinon poliquistico', 'PKD1 / cilia / mTOR', 'kidney volume / copeptin / cyst growth', 'organoide renal ciliar y cohorte imaging', 'cilio primario, proliferacion y fluido tubular', 'disease-modifying genotype-first', 81],
        ['bladder-pain', 'Cistitis intersticial', 'urothelial barrier / mast cell axis', 'pain score / urinary cytokines / barrier markers', 'urotelio humano y cohorte sintomas', 'barrera urotelial, inflamacion y dolor', 'subfenotipos inflamatorio-neural', 58],
        ['prostate-bph', 'Hiperplasia prostatica benigna', 'androgen / stromal inflammation', 'IPSS / PSA density / stromal markers', 'organoide prostatico y cohortes imaging', 'androgenos, estroma e inflamacion', 'crecimiento y obstruccion personalizada', 62]
      ]
    },
    {
      family: 'Respiratorio', short: 'Resp', rows: [
        ['asthma-t2', 'Asma tipo 2', 'IL5 / IL4R / TSLP', 'eosinofilos / FeNO / IgE / exacerbaciones', 'epitelio aereo humano y cohorte respiratoria', 'inflamacion tipo 2, epitelio y eosinofilos', 'endotipo molecular y respuesta biologica', 82],
        ['asthma-non-t2', 'Asma no tipo 2', 'IL17 / neutrophil axis / epithelial stress', 'neutrofilos / sputum RNA / exacerbaciones', 'epitelio aereo y organ-on-chip', 'inflamacion neutrofilica y estres epitelial', 'subfenotipo sin biomarcador clasico', 68],
        ['copd-emphysema', 'EPOC enfisema', 'MMP12 / neutrophil elastase / oxidative stress', 'FEV1 decline / elastase / CT emphysema', 'epitelio aereo y modelo alveolar humano', 'matriz, elastasa y estres oxidativo', 'progresion estructural y readout longitudinal', 72],
        ['ipf-fibrosis', 'Fibrosis pulmonar idiopatica', 'TGF beta / integrin alphaV / MUC5B', 'MMP7 / COL1A1 / HRCT fibrosis', 'organoide alveolar y co-cultivo fibroblasto', 'fibrosis, matriz y mecanotransduccion', 'ventana antifibrotica y ECM', 74],
        ['sarcoidosis-granuloma', 'Sarcoidosis', 'TNF / antigen presentation / granuloma', 'ACE / sIL2R / imaging granuloma', 'modelo inmune ex vivo y cohorte imaging', 'granuloma, macrofago y respuesta T', 'actividad inflamatoria y organo diana', 61],
        ['cystic-fibrosis-airway', 'Fibrosis quistica pulmonar', 'CFTR / ENaC / mucostasis', 'sweat chloride / CFTR current / mucociliary function', 'epitelio aereo humano y organoide intestinal', 'transporte ionico, moco e inflamacion', 'rescate funcional por variante', 90],
        ['ards-endothelium', 'SDRA / ARDS', 'endothelial leak / complement / NETs', 'oxygenation / endothelial markers / cytokines', 'pulmon-on-chip y cohorte UCI', 'endotelio, inflamacion y dano alveolar', 'subfenotipo hiper-inflamatorio', 64],
        ['sleep-apnea-metabolic', 'Apnea del sueno', 'intermittent hypoxia / oxidative stress', 'AHI / hypoxia burden / cardiometabolic markers', 'cohorte wearable y modelo vascular', 'hipoxia intermitente, inflamacion y metabolismo', 'riesgo cardiovascular personalizado', 59]
      ]
    },
    {
      family: 'Inmunologia y autoinmune', short: 'Immune', rows: [
        ['lupus-ifn', 'Lupus sistemico', 'IFN-I / JAK-STAT / plasmacytoid DC', 'firma IFN / complemento / autoanticuerpos', 'PBMC humanas y organ-on-chip inmune', 'interferon, complemento y autoinmunidad', 'subpoblaciones y actividad clinica', 80],
        ['rheumatoid-jak-tnf', 'Artritis reumatoide', 'JAK / TNF / synovial macrophage', 'CRP / anti-CCP / DAS28 / JAK signature', 'sinoviocitos humanos y PBMC', 'sinovitis, citocinas y destruccion articular', 'respuesta predictiva por tejido', 78],
        ['ibd-il23', 'Enfermedad inflamatoria intestinal', 'IL23 / TNF / barrier repair', 'calprotectina / mucosal healing / IL23 signature', 'organoide intestinal y cohorte endoscopica', 'IL23-Th17, barrera epitelial y TNF', 'mucosa activa y reparacion', 81],
        ['psoriasis-il17', 'Psoriasis', 'IL17 / IL23 / keratinocyte stress', 'PASI / IL17 signature / transcriptomica piel', 'piel reconstruida y cohorte dermatologica', 'queratinocitos, Th17 e inflamacion cutanea', 'readout tisular de respuesta', 80],
        ['atopic-dermatitis', 'Dermatitis atopica', 'IL4R / IL13 / barrier genes', 'EASI / TARC / filaggrin status', 'piel reconstruida y cohorte alergica', 'barrera cutanea, tipo 2 y prurito', 'estratificacion barrera-inflamacion', 76],
        ['scleroderma-fibrosis', 'Esclerosis sistemica', 'TGF beta / endothelin / fibroblast activation', 'skin score / CXCL4 / nailfold imaging', 'fibroblasto humano y organ-on-chip vascular', 'fibrosis, vasculopatia e inflamacion', 'progresion fibrotica y vascular', 70],
        ['sjogren-bcell', 'Sindrome de Sjogren', 'BAFF / B cell / epithelial stress', 'salivary flow / autoantibodies / gland RNA', 'organoide glandular y PBMC', 'epitelio glandular, B cells e interferon', 'actividad glandular y riesgo linfoma', 66],
        ['vasculitis-anca', 'Vasculitis ANCA', 'MPO / PR3 / neutrophil NETs', 'ANCA titer / NET markers / renal activity', 'neutrofilos ex vivo y cohorte renal', 'NETosis, complemento y dano vascular', 'prediccion de recaida y organo', 72],
        ['myositis-ifn', 'Miopatia inflamatoria', 'IFN / MHC-I / muscle immune axis', 'CK / autoantibodies / muscle MRI', 'miotubos humanos y cohorte imaging', 'inmunidad muscular, interferon y dano tisular', 'subtipo autoanticuerpo-first', 69]
      ]
    },
    {
      family: 'Gastro-hepatico', short: 'GI', rows: [
        ['celiac-hla', 'Enfermedad celiaca', 'HLA-DQ2/8 / transglutaminase / barrier', 'tTG-IgA / villous score / T cell response', 'organoide intestinal y cohorte dieta', 'antigeno gluten, barrera y T cells', 'respuesta inmune y reparacion mucosa', 77],
        ['crohn-fistula', 'Crohn fistulizante', 'TNF / IL23 / matrix remodeling', 'calprotectina / MRI fistula / cytokines', 'organoide intestinal y tejido fistula', 'barrera, inflamacion transmural y matriz', 'subtipo tisular de refractariedad', 74],
        ['ulcerative-colitis', 'Colitis ulcerosa', 'IL23 / epithelial repair / microbiome', 'Mayo score / histology / mucosal RNA', 'organoide colonico y cohorte endoscopica', 'barrera epitelial, IL23 y microbiota', 'curacion mucosa y prevencion recaida', 76],
        ['psc-bile-duct', 'Colangitis esclerosante primaria', 'bile duct injury / immune fibrosis', 'ALP / MRCP / bile acid profile', 'organoide biliar y cohorte hepatobiliar', 'conducto biliar, fibrosis e inmunidad', 'progresion colangiopatica', 62],
        ['cirrhosis-portal', 'Cirrosis descompensada', 'fibrosis / portal hypertension / inflammation', 'MELD / elastography / cytokines', 'cohorte hepatica y organoide hepatico', 'fibrosis, portal hypertension y inflamacion', 'riesgo de descompensacion', 69],
        ['pancreatitis-chronic', 'Pancreatitis cronica', 'PRSS1 / CFTR / ductal fibrosis', 'elastase fecal / pain score / duct imaging', 'organoide pancreatico y cohorte dolor', 'dano acinar, conducto y fibrosis', 'subtipos genetico-fibroticos', 61],
        ['eosinophilic-esophagitis', 'Esofagitis eosinofilica', 'IL13 / epithelial barrier / eosinophils', 'eosinophil count / transcriptomic score', 'epitelio esofagico y cohorte alergica', 'tipo 2, barrera y remodelado esofagico', 'biomarcador de actividad tisular', 73],
        ['ibs-visceral', 'Sindrome intestino irritable', 'gut-brain axis / mast cell / microbiome', 'pain score / motility / microbiome profile', 'cohorte digital y organoide intestinal-neural', 'eje intestino-cerebro, barrera y sensibilidad visceral', 'subfenotipos funcionales medibles', 54]
      ]
    },
    {
      family: 'Enfermedad rara y genetica', short: 'Rare', rows: [
        ['dmd-dystrophin', 'Distrofia muscular de Duchenne', 'DMD / dystrophin restoration', 'distrofina / CK / funcion contractil', 'miotubos de paciente y organoide muscular', 'sarcolema, reparacion muscular y fibrosis', 'estrategia exon/genotype-first', 88],
        ['sma-smn2', 'Atrofia muscular espinal', 'SMN2 splicing / SMN protein', 'SMN protein / motor score / NfL', 'motoneuronas iPSC y cohorte pediatrica', 'splicing, supervivencia motoneuronal y ventana temporal', 'restauracion funcional temprana', 90],
        ['fabry-gla', 'Enfermedad de Fabry', 'GLA / lyso-Gb3 substrate axis', 'lyso-Gb3 / renal function / cardiomyopathy', 'iPSC endotelial-cardiaca y cohorte rara', 'lisosoma, esfingolipidos y dano organico', 'sustrato y progresion organo-especifica', 84],
        ['pompe-gaa', 'Enfermedad de Pompe', 'GAA / glycogen clearance / autophagy', 'GAA activity / glycogen / motor-respiratory score', 'miotubos y cohorte neuromuscular', 'lisosoma, glucogeno y autofagia muscular', 'actividad enzimatica y funcion', 83],
        ['gauchers-gba', 'Gaucher', 'GBA1 / macrophage lysosome', 'lyso-Gb1 / chitotriosidase / organ volume', 'macrofagos iPSC y cohorte rara', 'lisosoma macrofagico e inflamacion', 'estratificacion organica y neurologica', 82],
        ['wilson-atp7b', 'Enfermedad de Wilson', 'ATP7B / copper transport', 'cobre libre / ceruloplasmina / hepatic markers', 'organoide hepatico y cohorte metabolica', 'transporte de cobre y dano hepatico-neural', 'rescate funcional de transporte', 80],
        ['rett-mecp2', 'Sindrome de Rett', 'MECP2 / synaptic maturation', 'EEG / breathing events / neuronal RNA', 'organoide cortical y neuronas iPSC', 'epigenetica neuronal, sinapsis y desarrollo', 'ventana de restauracion neuronal', 76],
        ['angelman-ube3a', 'Sindrome de Angelman', 'UBE3A imprinting / synaptic plasticity', 'EEG delta / motor score / UBE3A expression', 'neuronas iPSC y organoide cortical', 'imprinting, ubiquitina y plasticidad sinaptica', 'reactivacion alelica y readout neuronal', 78],
        ['fragilex-fmr1', 'X fragil', 'FMR1 / synaptic translation', 'FMRP / EEG / mGluR signature', 'organoide cortical y neuronas iPSC', 'traduccion sinaptica y excitabilidad', 'biomarcador funcional de rescate', 77],
        ['cmt-pmp22', 'Charcot-Marie-Tooth', 'PMP22 / Schwann myelination', 'nerve conduction / PMP22 expression', 'celulas de Schwann iPSC y axon co-culture', 'mielina periferica y transporte axonal', 'readout de mielinizacion humana', 74],
        ['hereditary-angioedema', 'Angioedema hereditario', 'SERPING1 / kallikrein pathway', 'C4 / C1-INH activity / attack frequency', 'cohorte rara y plasma functional assays', 'complemento, bradicinina y permeabilidad', 'prevencion genotype-functional', 81],
        ['primary-ciliary-dyskinesia', 'Discinesia ciliar primaria', 'DNAH5 / ciliary beat', 'ciliary beat frequency / nasal NO / imaging', 'epitelio aereo de paciente y organoide ciliado', 'motilidad ciliar, transporte mucociliar e infeccion recurrente', 'readout directo de cilia', 79]
      ]
    },
    {
      family: 'Hematologia no oncologica', short: 'Heme', rows: [
        ['sickle-hbb', 'Drepanocitosis', 'HBB / BCL11A / HbF switching', 'HbF / hemolysis / vaso-occlusive events', 'eritroides de paciente y cohorte hematologica', 'hemoglobina, eritropoyesis y inflamacion hemolitica', 'genotype-first y HbF funcional', 91],
        ['beta-thalassemia', 'Beta talasemia', 'HBB / ineffective erythropoiesis', 'HbA/HbF / transfusion burden / iron markers', 'eritroides iPSC y cohorte transfusional', 'globina, eritropoyesis y hierro', 'restauracion de globina y carga hierro', 88],
        ['hemophilia-f8-f9', 'Hemofilia A/B', 'F8 / F9 / inhibitor risk', 'factor activity / bleed rate / inhibitor titer', 'cohorte hematologica y hepatocito humano', 'coagulacion, expresion hepatica e inmunogenicidad', 'actividad funcional y durabilidad', 88],
        ['itp-platelet', 'Purpura trombocitopenica inmune', 'Fc receptor / megakaryocyte axis', 'platelet count / autoantibodies / bleeding score', 'megacariocitos iPSC y PBMC', 'autoinmunidad plaquetaria y produccion medular', 'respuesta y recaida inmune', 67],
        ['aplastic-anemia', 'Anemia aplasica', 'T cell marrow attack / telomere biology', 'blood counts / telomere length / marrow cellularity', 'cohorte medular y HSPC ex vivo', 'ataque inmune, HSPC y telomero', 'subtipado inmune-genetico', 70],
        ['thrombosis-risk', 'Trombosis venosa recurrente', 'F5 / F2 / NETs / coagulation balance', 'D-dimer / thrombin generation / PRS', 'cohorte vascular y plasma funcional', 'coagulacion, inflamacion y endotelio', 'riesgo recurrente personalizado', 73]
      ]
    },
    {
      family: 'Oftalmologia', short: 'Oftalmo', rows: [
        ['amd-complement', 'Degeneracion macular', 'CFH / C3 / RPE stress', 'OCT drusen / complement markers / CFH genotype', 'RPE iPSC y organoide retina', 'complemento, RPE y inflamacion retinal', 'genetica-imagen-complemento', 82],
        ['diabetic-retinopathy', 'Retinopatia diabetica', 'VEGF / pericyte loss / inflammation', 'OCT-A / vascular leakage / HbA1c', 'retina-on-chip y cohorte imaging', 'microvasculatura, VEGF y dano metabolico', 'prediccion vascular longitudinal', 78],
        ['glaucoma-retinal-ganglion', 'Glaucoma', 'MYOC / neuroprotection / pressure axis', 'OCT RNFL / IOP / visual field slope', 'organoide retina y celulas ganglionares iPSC', 'presion, neurodegeneracion y matriz trabecular', 'dano ganglionar y progresion', 75],
        ['retinitis-pigmentosa', 'Retinitis pigmentosa', 'RHO / USH2A / photoreceptor stress', 'ERG / OCT / photoreceptor markers', 'organoide retina de paciente', 'fotoreceptor, cilio y degeneracion retinal', 'genotype-first de fotoreceptor', 83],
        ['stargardt-abca4', 'Stargardt', 'ABCA4 / retinal lipid toxicity', 'autofluorescence / ABCA4 variant / ERG', 'organoide retina y RPE iPSC', 'transporte retinal, lipofuscina y RPE', 'sustrato toxico y rescate', 81],
        ['uveitis-autoimmune', 'Uveitis autoinmune', 'IL6 / TNF / retinal immune axis', 'flare score / OCT / cytokines', 'cohorte ocular y sistema inmune ex vivo', 'inflamacion ocular y barrera hemato-retiniana', 'actividad local y respuesta', 69],
        ['dry-eye-neuroimmune', 'Ojo seco severo', 'lacrimal gland / neuroimmune axis', 'tear osmolarity / cytokines / symptom score', 'organoide glandula lagrimal y cohorte sintomas', 'barrera ocular, glandula y neuroinflamacion', 'subtipo inflamatorio-neural', 58]
      ]
    },
    {
      family: 'Dermatologia', short: 'Derma', rows: [
        ['hidradenitis-suppurativa', 'Hidradenitis supurativa', 'IL1 / TNF / follicular rupture', 'lesion count / cytokines / microbiome', 'piel reconstruida y cohorte dermatologica', 'foliculo, inflamacion innata y microbioma', 'estratificacion inflamatoria profunda', 67],
        ['vitiligo-ifng', 'Vitiligo', 'IFN gamma / CXCL10 / melanocyte stress', 'depigmentation score / CXCL10 / melanocyte markers', 'melanocitos iPSC y piel reconstruida', 'autoinmunidad melanocitaria e interferon', 'actividad y repigmentacion', 72],
        ['alopecia-jak', 'Alopecia areata', 'JAK-STAT / hair follicle immune privilege', 'SALT score / IFN signature / follicle markers', 'organoide folicular y PBMC', 'privilegio inmune folicular y citocinas', 'respuesta inmune y regeneracion folicular', 73],
        ['fibrotic-scar', 'Cicatriz hipertrofica / queloide', 'TGF beta / mechanotransduction / fibroblast', 'collagen turnover / stiffness / imaging', 'fibroblasto dermico y matriz 3D', 'fibrosis cutanea, tension y ECM', 'readout mecanico-fibrotico', 61],
        ['rosacea-neurovascular', 'Rosacea', 'TRPV / cathelicidin / neurovascular axis', 'erythema imaging / LL37 / symptom score', 'piel reconstruida y cohorte imaging', 'neurovascular, inmunidad innata y barrera', 'fenotipos vascular-inflamatorios', 57],
        ['wound-healing-diabetic', 'Herida diabetica cronica', 'VEGF / macrophage polarization / matrix', 'wound closure / perfusion / protease activity', 'piel-on-chip y cohorte wound imaging', 'angiogenesis, macrofago y matriz', 'cierre cuantitativo y riesgo infeccion', 66]
      ]
    },
    {
      family: 'Musculoesqueletico', short: 'MSK', rows: [
        ['osteoporosis-rankl', 'Osteoporosis', 'RANKL / WNT / sclerostin', 'BMD / CTX-P1NP / fracture risk', 'osteoblasto-osteoclasto humano y cohorte DXA', 'remodelado oseo, WNT y resorcion', 'riesgo dinamico de fractura', 78],
        ['osteoarthritis-cartilage', 'Artrosis', 'cartilage senescence / IL1 / WNT', 'cartilage thickness / COMP / pain score', 'organoide cartilago y cohorte imaging', 'cartilago, sinovitis y mecanobiologia', 'subtipo inflamatorio-mecanico', 65],
        ['rheumatic-fibromyalgia', 'Fibromialgia', 'central sensitization / neuroimmune axis', 'pain digital phenotype / cytokines / sleep', 'cohorte wearable y sistema neuroinmune ex vivo', 'sensibilizacion central, sueno e inflamacion baja', 'biomarcador digital de dolor', 52],
        ['spinal-muscular-fatigue', 'Fatiga neuromuscular cronica', 'mitochondrial stress / autonomic axis', 'lactate / HRV / exertion response', 'miotubos humanos y cohorte de esfuerzo', 'metabolismo muscular, mitocondria y disautonomia', 'readout post-esfuerzo reproducible', 55],
        ['ankylosing-spondylitis', 'Espondiloartritis axial', 'IL17 / HLA-B27 / enthesis', 'MRI inflammation / CRP / IL17 signature', 'enthesis-on-chip y cohorte imaging', 'entesis, IL17 y osificacion', 'actividad inflamatoria vs dano estructural', 73],
        ['tendon-degeneration', 'Tendinopatia cronica', 'tenocyte mechanotransduction / ECM', 'ultrasound texture / collagen turnover / pain', 'tenocitos humanos y matriz 3D', 'mecanotransduccion, matriz y inflamacion baja', 'regeneracion y carga mecanica', 56],
        ['muscle-sarcopenia', 'Sarcopenia', 'myostatin / mitochondrial function / inflammation', 'grip strength / D3-creatine / cytokines', 'miotubos y cohorte envejecimiento', 'musculo, mitocondria e inflamacion cronica', 'fragilidad muscular medible', 63]
      ]
    },
    {
      family: 'Salud femenina y reproductiva', short: 'Gyn', rows: [
        ['endometriosis-inflammation', 'Endometriosis', 'ESR1 / progesterone resistance / macrophage', 'pain score / CA125 / inflammatory signature', 'organoide endometrial y cohorte imaging', 'hormonas, invasion, inflamacion y fibrosis', 'biomarcador no invasivo y subtipos', 66],
        ['preeclampsia-placenta', 'Preeclampsia', 'placental angiogenesis / sFlt1 / immune tolerance', 'sFlt1-PlGF / blood pressure / placental RNA', 'organoide trofoblasto y cohorte obstetrica', 'placenta, endotelio y tolerancia inmune', 'prediccion temprana y severidad', 76],
        ['preterm-birth', 'Parto prematuro', 'inflammation / cervical remodeling / progesterone', 'cervical length / cytokines / microbiome', 'cohorte obstetrica y organoide cervix', 'inflamacion, matriz cervical y microbioma', 'riesgo dinamico de parto', 62],
        ['ovarian-insufficiency', 'Insuficiencia ovarica prematura', 'FOXL2 / follicle reserve / autoimmunity', 'AMH / FSH / ovarian imaging', 'organoide ovarico y cohorte endocrina', 'foliculogenesis, reserva ovarica e inmunidad', 'subtipo genetico-inmune', 64],
        ['uterine-fibroids', 'Miomas uterinos', 'MED12 / ECM / hormone signaling', 'bleeding score / MRI volume / collagen markers', 'organoide miometrial y cohorte imaging', 'hormonas, matriz y proliferacion muscular lisa', 'crecimiento y sintomas personalizados', 61],
        ['adenomyosis', 'Adenomiosis', 'estrogen inflammation / myometrial invasion', 'MRI junctional zone / pain / bleeding score', 'organoide endometrial-miometrial', 'invasion tisular, inflamacion y hormona', 'diferenciar dolor, sangrado e invasion', 57],
        ['recurrent-miscarriage', 'Perdida gestacional recurrente', 'immune tolerance / thrombophilia / endometrium', 'NK profile / clotting markers / endometrial receptivity', 'cohorte reproductiva y organoide endometrial', 'tolerancia inmune, coagulacion y implantacion', 'subfenotipos accionables', 59]
      ]
    },
    {
      family: 'Pediatria y desarrollo', short: 'Peds', rows: [
        ['bronchopulmonary-dysplasia', 'Displasia broncopulmonar', 'alveolarization / inflammation / oxygen injury', 'oxygen need / lung imaging / cytokines', 'organoide pulmonar neonatal y cohorte UCI', 'desarrollo alveolar, inflamacion y dano por oxigeno', 'prediccion de desarrollo pulmonar', 63],
        ['nec-enterocolitis', 'Enterocolitis necrotizante', 'intestinal barrier / TLR4 / microbiome', 'feeding tolerance / cytokines / microbiome', 'organoide intestinal neonatal y cohorte UCI', 'barrera intestinal, inmunidad innata y microbiota', 'riesgo temprano y severidad', 61],
        ['pediatric-sepsis', 'Sepsis pediatrica', 'immune paralysis / endothelial activation', 'cytokine panel / lactate / organ dysfunction', 'cohorte UCI y sangre ex vivo', 'inmunidad innata, endotelio y disfuncion organica', 'subfenotipo hiper/hipoinmune', 64],
        ['juvenile-arthritis', 'Artritis idiopatica juvenil', 'IL6 / JAK-STAT / synovial inflammation', 'joint score / CRP / cytokine signature', 'PBMC pediatrica y sinoviocitos', 'inflamacion articular y citocinas', 'respuesta por subtipo', 70],
        ['pediatric-obesity', 'Obesidad infantil', 'leptin-melanocortin / insulin resistance', 'BMI trajectory / CGM / appetite phenotype', 'cohorte pediatrica digital y metabolomica', 'apetito, metabolismo e inflamacion temprana', 'trayectoria de riesgo', 62],
        ['congenital-heart', 'Cardiopatia congenita', 'cardiac development / NOTCH / hemodynamic stress', 'echo phenotype / genetic panel / BNP', 'organoide cardiaco y cohorte quirurgica', 'desarrollo cardiaco, hemodinamica y remodelado', 'genotipo-fenotipo quirurgico', 66]
      ]
    },
    {
      family: 'Infeccioso y postinfeccioso', short: 'Inf', rows: [
        ['long-covid-endothelium', 'Long COVID / postviral', 'endothelial immune dysfunction / mast cell axis', 'fatigue score / cytokines / endothelial markers', 'cohorte longitudinal y endotelio humano ex vivo', 'inflamacion persistente, endotelio y disautonomia', 'subfenotipos reproducibles postviral', 58],
        ['post-sepsis-syndrome', 'Sindrome post-sepsis', 'immune remodeling / mitochondrial stress', 'fatigue / infections / monocyte phenotype', 'cohorte UCI longitudinal y PBMC ex vivo', 'inmunidad entrenada, mitocondria y recuperacion', 'riesgo de secuelas y readout inmune', 56],
        ['tuberculosis-latency', 'Tuberculosis latente', 'T cell exhaustion / granuloma control', 'IGRA / PET inflammation / T cell markers', 'cohorte clinica y modelo inmune ex vivo', 'granuloma, inmunidad T y control de latencia', 'estratificar riesgo de reactivacion', 68],
        ['hiv-reservoir', 'VIH reservorio persistente', 'latent reservoir / immune activation', 'reservoir size / immune activation / viral markers', 'cohorte tratada y celulas T ex vivo', 'latencia, activacion inmune y persistencia', 'medir reservorio y inflamacion residual', 72],
        ['chronic-hepatitis-b', 'Hepatitis B cronica', 'cccDNA / immune tolerance / liver inflammation', 'HBsAg / HBV RNA / ALT / immune markers', 'organoide hepatico y cohorte hepatologia', 'persistencia viral, inmunidad hepática y dano', 'control funcional y biomarcador temprano', 74],
        ['post-lyme-fatigue', 'Sindrome post-infeccioso con fatiga', 'neuroimmune / autonomic dysfunction', 'HRV / cytokines / symptom clusters', 'cohorte longitudinal y sistema inmune ex vivo', 'disautonomia, inflamacion baja y recuperacion', 'fenotipos medibles de fatiga', 50],
        ['antimicrobial-resistance-host', 'Riesgo por resistencia antimicrobiana', 'host response / microbiome resilience', 'host transcriptome / microbiome diversity / outcomes', 'cohorte clinica y microbioma', 'respuesta del hospedador, microbioma y severidad', 'prediccion de desenlace sin diseno patogeno', 60],
        ['vaccine-nonresponse', 'No respuesta vacunal', 'B cell memory / HLA / innate training', 'antibody titer / memory B cells / IFN response', 'cohorte inmunologica y PBMC ex vivo', 'memoria B, HLA e inmunidad innata', 'perfil de respuesta y refuerzo', 67]
      ]
    },
    {
      family: 'Dolor y neurologia sensorial', short: 'Pain', rows: [
        ['neuropathic-pain', 'Dolor neuropatico', 'Nav1.7 / microglia / neuroimmune axis', 'pain digital phenotype / QST / cytokines', 'neuronas sensoriales iPSC y cohorte dolor', 'canales sodio, neuroinmunidad y sensibilizacion', 'subtipo sensorial tratable', 61],
        ['trigeminal-neuralgia', 'Neuralgia trigeminal', 'Nav channels / myelin injury', 'attack frequency / MRI nerve / sensory threshold', 'neuronas sensoriales y cohorte imaging', 'excitabilidad, mielina y dano nervioso', 'biomarcador de hiperexcitabilidad', 57],
        ['diabetic-neuropathy', 'Neuropatia diabetica', 'metabolic injury / Nav1.8 / microvascular stress', 'QST / skin biopsy / CGM', 'neuronas sensoriales iPSC y cohorte metabolica', 'metabolismo, microvasculatura y axon', 'progresion sensorial y metabolica', 64],
        ['chemotherapy-neuropathy', 'Neuropatia por quimioterapia', 'mitochondrial axon stress / neuroinflammation', 'QST / NfL / symptom score', 'neuronas sensoriales iPSC y cohorte oncologica', 'axon, mitocondria y neuroinflamacion', 'prevencion y susceptibilidad', 60],
        ['cluster-headache', 'Cefalea en racimos', 'hypothalamic-trigeminal / CGRP', 'attack rhythm / CGRP / sleep markers', 'cohorte digital y modelo trigeminal', 'ritmo hipotalamico, trigemino y neuropeptidos', 'periodicidad y respuesta', 55],
        ['chronic-pelvic-pain', 'Dolor pelvico cronico', 'neuroimmune / pelvic floor / inflammation', 'pain map / cytokines / digital phenotype', 'cohorte multimodal y tejido ex vivo', 'sensibilizacion, inflamacion y musculo', 'subfenotipo organo-neural', 52]
      ]
    },
    {
      family: 'Envejecimiento y fragilidad', short: 'Aging', rows: [
        ['frailty-inflammaging', 'Fragilidad', 'inflammaging / mitochondrial reserve', 'gait speed / IL6 / metabolomics', 'cohorte geriatrica y organoide muscular', 'inflamacion cronica, mitocondria y reserva funcional', 'riesgo funcional longitudinal', 60],
        ['sarcopenic-obesity', 'Obesidad sarcopenica', 'myostatin / adipose inflammation / insulin resistance', 'DXA / grip strength / adipokines', 'miotubos-adipocitos y cohorte metabolica', 'musculo, grasa e inflamacion metabolica', 'fenotipo compuesto tratable', 59],
        ['immunosenescence', 'Inmunosenescencia', 'T cell exhaustion / clonal hematopoiesis', 'T cell repertoire / CHIP variants / vaccine response', 'cohorte envejecimiento y PBMC ex vivo', 'senescencia inmune, clones y memoria', 'riesgo infeccioso e inflamatorio', 62],
        ['cognitive-frailty', 'Fragilidad cognitiva', 'vascular inflammation / synaptic resilience', 'digital cognition / NfL / gait-cognition coupling', 'cohorte multimodal y organoide neurovascular', 'vascular, sinapsis y reserva cognitiva', 'interseccion cognicion-movilidad', 57],
        ['cellular-senescence', 'Senescencia tisular', 'p16 / SASP / tissue fibrosis', 'SASP panel / epigenetic clock / tissue stiffness', 'organoide tisular y cohorte multiomica', 'senescencia, inflamacion y matriz', 'readout de envejecimiento accionable', 58],
        ['polypharmacy-risk', 'Riesgo por polifarmacia', 'pharmacogenomics / frailty metabolism', 'ADR score / CYP genotype / digital adherence', 'cohorte farmaco-genomica y datos clinicos', 'metabolismo farmacos, fragilidad y eventos', 'decision support traslacional', 55]
      ]
    },
    {
      family: 'Regenerativa y lesion', short: 'Regen', rows: [
        ['spinal-cord-injury', 'Lesion medular', 'axon regeneration / glial scar / inflammation', 'motor score / NfL / MRI tract', 'organoide neural y cohorte rehabilitacion', 'axon, cicatriz glial y neuroinflamacion', 'ventana regenerativa y recuperacion', 60],
        ['tbi-neuroinflammation', 'Traumatismo craneoencefalico', 'NfL / microglia / vascular leak', 'NfL / GFAP / imaging lesion burden', 'organoide neurovascular y cohorte trauma', 'dano axonal, endotelio y neuroinflamacion', 'prediccion de secuelas', 62],
        ['myocardial-repair', 'Reparacion post-infarto', 'cardiomyocyte stress / fibrosis / angiogenesis', 'troponin / scar MRI / collagen turnover', 'cardioide y cohorte post-infarto', 'necrosis, fibrosis y angiogenesis', 'remodelado y regeneracion funcional', 64],
        ['liver-regeneration', 'Regeneracion hepatica', 'YAP-TAZ / bile acid signaling / inflammation', 'ALT recovery / liver volume / bile acids', 'organoide hepatico y cohorte cirugia', 'proliferacion hepatica, bilis e inflamacion', 'capacidad regenerativa personalizada', 65],
        ['cartilage-repair', 'Reparacion de cartilago', 'chondrocyte anabolic-catabolic balance', 'MRI cartilage / COMP / pain-function', 'organoide cartilago y matriz 3D', 'cartilago, carga mecanica y matriz', 'respuesta regenerativa estructural', 56],
        ['peripheral-nerve-repair', 'Reparacion nervio periferico', 'Schwann cell repair / axon guidance', 'nerve conduction / imaging / sensory recovery', 'axon-Schwann co-culture y cohorte lesion', 'regeneracion axonal, mielina y guia', 'recuperacion sensorial-motora', 58]
      ]
    }
  ];

  const seeds = groups.flatMap(group => group.rows.map((row, index) => ({
    id: `${group.short.toLowerCase()}-${row[0]}`,
    family: group.family,
    short: group.short,
    disease: row[1],
    target: row[2],
    biomarker: row[3],
    model: row[4],
    pathway: row[5],
    focus: row[6],
    maturity: row[7] || 65,
    rank: index + 1
  })));

  const api = {
    version: 1,
    contexts,
    seeds
  };
  if (typeof window !== 'undefined') window.SynBioTranslationalAtlasData = api;
  else if (typeof globalThis !== 'undefined') globalThis.SynBioTranslationalAtlasData = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
