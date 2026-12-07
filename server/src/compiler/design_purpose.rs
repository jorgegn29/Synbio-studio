//! Design-purpose notes. They are context for a person reading the file.
//! They are not a biosafety approval, a clinical authorization, or legal advice.

use crate::compiler::ast::{CircuitDecl, Item, Program};

pub const CODE: &str = "PURPOSE";

const KNOWN: &[&str] = &["research", "industry", "therapeutic", "human_enhancement"];

pub fn normalize(raw: &str) -> String {
    raw.trim()
        .trim_matches('"')
        .to_lowercase()
        .replace([' ', '-'], "_")
}

pub fn is_known(purpose: &str) -> bool {
    KNOWN.contains(&purpose)
}

/// `purpose: research` or `purpose: "research"` on its own line.
pub fn from_line(line: &str) -> Option<String> {
    let trimmed = line.trim();
    if trimmed.starts_with("//") || trimmed.starts_with('#') {
        return None;
    }
    let rest = trimmed.strip_prefix("purpose")?;
    let rest = rest.trim_start();
    let rest = rest.strip_prefix(':')?;
    let token = rest
        .trim()
        .trim_end_matches([',', ';'])
        .trim()
        .trim_matches('"');
    let token = token.split_whitespace().next().unwrap_or("");
    if token.is_empty() {
        None
    } else {
        Some(normalize(token))
    }
}

pub fn message(purpose: &str) -> (bool, String) {
    let known = is_known(purpose);
    let text = match purpose {
        "research" => "Propósito declarado: investigación. Sigue haciendo falta la revisión de bioseguridad de la institución. Un escaneo de palabras en este estudio no es una aprobación. Esto es información general, no es asesoramiento legal.",
        "industry" => "Propósito declarado: industria. Un archivo compilado no es un registro de lote ni una autorización de fabricación. Esto es información general, no es asesoramiento legal.",
        "therapeutic" => "Propósito declarado: terapéutico. Este circuito no es un medicamento, ni un ensayo clínico, ni un permiso para administrar nada a una persona. Esto es información general, no es asesoramiento legal ni asesoramiento médico.",
        "human_enhancement" => "Propósito declarado: mejora humana. Este estudio no diseña ni aprueba cambios en personas, y elegir esta etiqueta no crea un protocolo. Esto es información general, no es asesoramiento legal ni asesoramiento médico.",
        other => {
            return (
                false,
                format!(
                    "El propósito «{other}» no es uno de: research, industry, therapeutic, human_enhancement. No se aplicó una nota de contexto."
                ),
            );
        }
    };
    (known, text.to_string())
}

pub fn compile_notes(program: &Program) -> Vec<String> {
    program
        .items
        .iter()
        .filter_map(|item| match item {
            Item::Circuit(circuit) => note_for_circuit(circuit),
            _ => None,
        })
        .collect()
}

fn note_for_circuit(circuit: &CircuitDecl) -> Option<String> {
    let purpose = circuit.body.design_purpose.as_ref()?;
    let (_known, text) = message(purpose);
    Some(format!("[{CODE}] {text}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn known_purposes_say_this_is_not_legal_advice() {
        for purpose in KNOWN {
            let (known, text) = message(purpose);
            assert!(known, "{purpose}");
            assert!(
                text.contains("no es asesoramiento legal"),
                "{purpose}: {text}"
            );
        }
        let (_, enhancement) = message("human_enhancement");
        assert!(enhancement.contains("no crea un protocolo"));
        assert!(!enhancement.contains("ATG"));
    }

    #[test]
    fn a_line_parses_and_an_unknown_value_is_flagged() {
        assert_eq!(
            from_line("    purpose: research").as_deref(),
            Some("research")
        );
        assert_eq!(
            from_line("purpose: \"human_enhancement\",").as_deref(),
            Some("human_enhancement")
        );
        assert_eq!(from_line("// purpose: research"), None);
        let (known, text) = message("clinic");
        assert!(!known);
        assert!(text.contains("clinic"));
    }
}
