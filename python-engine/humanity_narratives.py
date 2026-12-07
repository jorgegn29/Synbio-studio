"""Deterministic notes for the Humanity 2.0 guide.

Templates only. They do not call a language model and they do not claim
a quantum device, a clinical result, or a prediction of the year 2050.
"""

from __future__ import annotations

import math
from typing import Dict, List, Optional, Sequence

PURPOSES = ("research", "industry", "therapeutic", "human_enhancement")

_PURPOSE_EN = {
    "research": (
        "Declared purpose: research. Institutional biosafety review still applies. "
        "A keyword scan in this studio is not an approval. This is general information, not legal advice."
    ),
    "industry": (
        "Declared purpose: industry. A compiled file is not a batch record or a manufacturing authorization. "
        "This is general information, not legal advice."
    ),
    "therapeutic": (
        "Declared purpose: therapeutic. This circuit is not a medicine, a clinical trial, or permission to dose a person. "
        "Work with people belongs with the competent authority and an ethics board. "
        "This is general information, not legal advice and not medical advice."
    ),
    "human_enhancement": (
        "Declared purpose: human enhancement. This studio does not design or approve changes to people, "
        "and choosing this label does not create a protocol. Consent, equity, and safety are not settled by a compiler. "
        "This is general information, not legal advice and not medical advice."
    ),
}

_PURPOSE_ES = {
    "research": (
        "Propósito declarado: investigación. Sigue haciendo falta la revisión de bioseguridad de la institución. "
        "Un escaneo de palabras en este estudio no es una aprobación. Esto es información general, no es asesoramiento legal."
    ),
    "industry": (
        "Propósito declarado: industria. Un archivo compilado no es un registro de lote ni una autorización de fabricación. "
        "Esto es información general, no es asesoramiento legal."
    ),
    "therapeutic": (
        "Propósito declarado: terapéutico. Este circuito no es un medicamento, ni un ensayo clínico, ni un permiso para administrar nada a una persona. "
        "El trabajo con personas corresponde a la autoridad competente y a un comité de ética. "
        "Esto es información general, no es asesoramiento legal ni asesoramiento médico."
    ),
    "human_enhancement": (
        "Propósito declarado: mejora humana. Este estudio no diseña ni aprueba cambios en personas, y elegir esta etiqueta no crea un protocolo. "
        "El consentimiento, la equidad y la seguridad no los resuelve un compilador. "
        "Esto es información general, no es asesoramiento legal ni asesoramiento médico."
    ),
}


def normalize_purpose(value: str) -> str:
    return str(value or "").strip().strip('"').lower().replace(" ", "_").replace("-", "_")


def parse_purpose(value: str) -> Optional[str]:
    key = normalize_purpose(value)
    return key if key in PURPOSES else None


def purpose_note(value: str, lang: str = "en") -> Dict[str, str]:
    purpose = parse_purpose(value)
    table = _PURPOSE_ES if lang == "es" else _PURPOSE_EN
    if purpose is None:
        known = ", ".join(PURPOSES)
        if lang == "es":
            message = f"El propósito «{value}» no es uno de: {known}. No se aplicó una nota de contexto."
        else:
            message = f'Purpose "{value}" is not one of: {known}. No context note was applied.'
        return {"code": "PURPOSE", "severity": "warning", "purpose": "", "message": message}
    return {"code": "PURPOSE", "severity": "info", "purpose": purpose, "message": table[purpose]}


def summarize_spread(values: Sequence[float]) -> Dict[str, object]:
    clean = [float(item) for item in values if item is not None and math.isfinite(float(item))]
    if not clean:
        return {"values": [], "n": 0, "mean": 0.0, "std": 0.0, "min": 0.0, "max": 0.0, "cv": None}
    mean = sum(clean) / len(clean)
    variance = sum((item - mean) ** 2 for item in clean) / len(clean)
    std = math.sqrt(variance)
    return {
        "values": clean,
        "n": len(clean),
        "mean": mean,
        "std": std,
        "min": min(clean),
        "max": max(clean),
        "cv": None if mean == 0 else std / mean,
    }


def format_count(value: float) -> str:
    if not math.isfinite(value):
        return "nan"
    rounded = round(float(value) * 10) / 10
    if float(rounded).is_integer():
        return str(int(rounded))
    return f"{rounded:.1f}"


def quantum_note(spread: Dict[str, object], lang: str, circuit: str, seeds: Sequence[int]) -> Dict[str, object]:
    mean = format_count(float(spread.get("mean") or 0))
    std = format_count(float(spread.get("std") or 0))
    low = format_count(float(spread.get("min") or 0))
    high = format_count(float(spread.get("max") or 0))
    seed_text = ", ".join(str(seed) for seed in seeds) or "none"
    if lang == "es":
        method = (
            f"Circuito {circuit}. Semillas {seed_text}. Recuento final: media {mean}, "
            f"desviación {std}, mínimo {low}, máximo {high}. "
            "Cada semilla repite el mismo algoritmo de Gillespie con otra serie de números aleatorios clásicos. No es un cúbit."
        )
        could = [
            "Un ordenador cuántico, en el modelo teórico, puede representar superposiciones y, en algunos problemas de álgebra lineal, usar interferencia. "
            "Eso es una frase sobre modelos de cómputo, no una medida de este motor."
        ]
        could_not = [
            "Este motor no ejecuta un backend cuántico.",
            "No pone el circuito en un estado cuántico y no acelera la simulación con cúbits.",
            "La dispersión es la de un modelo estocástico clásico entre semillas. Otra semilla es otro sorteo, no una célula medida y no una ventaja cuántica.",
            "Esta incertidumbre no es el principio de Heisenberg.",
        ]
        title = "Incertidumbre de un circuito, sin un ordenador cuántico"
    else:
        method = (
            f"Circuit {circuit}. Seeds {seed_text}. Final count: mean {mean}, "
            f"standard deviation {std}, minimum {low}, maximum {high}. "
            "Each seed repeats the same Gillespie algorithm with a different stream of classical random numbers. It is not a qubit."
        )
        could = [
            "A quantum computer, in the theoretical model, can represent superpositions and, for some linear-algebra problems, use interference. "
            "That is a statement about models of computation, not a measurement this engine made."
        ]
        could_not = [
            "This engine does not run a quantum backend.",
            "It does not put the circuit into a quantum state and it does not speed the simulation up with qubits.",
            "The spread is that of a classical stochastic model across seeds. Another seed is another draw, not a measured cell and not a quantum advantage.",
            "This uncertainty is not Heisenberg's principle.",
        ]
        title = "Uncertainty of a circuit, without a quantum computer"
    return {"title": title, "method": method, "could": could, "could_not": could_not}


def year_2050_vignette(
    circuit: str,
    species: str,
    spread: Dict[str, object],
    seeds: Sequence[int],
    total_time: float,
    solver: str,
    lang: str = "en",
) -> Dict[str, object]:
    values = list(spread.get("values") or [])
    seed_text = ", ".join(str(seed) for seed in seeds) or ("ninguna" if lang == "es" else "none")
    species_name = species or ("ninguna" if lang == "es" else "none")
    if lang == "es":
        assumptions = [
            f"Los números salen de {solver} sobre «{circuit}», especie {species_name}.",
            f"Ventana de la corrida: {total_time} unidades de tiempo del modelo, semillas {seed_text}.",
            "El modelo cuenta reacciones químicas discretas. No es una célula medida.",
            "No hay escala de población, precio ni clínica en estas cuentas.",
        ]
        disclaimer = (
            "Esto no es una predicción. Es una plantilla rellenada con un resultado de simulación. "
            "No describe un experimento hecho, ni una política, ni el mundo en 2050."
        )
    else:
        assumptions = [
            f'The numbers come from {solver} on "{circuit}", species {species_name}.',
            f"Run window: {total_time} model time units, seeds {seed_text}.",
            "The model counts discrete chemical reactions. It is not a measured cell.",
            "There is no population scale, price, or clinic in these counts.",
        ]
        disclaimer = (
            "This is not a prediction. It is a template filled with a simulation result. "
            "It does not describe an experiment that was done, a policy, or the world in 2050."
        )
    if not values:
        scene = (
            "No hubo recuentos en la simulación, así que esta plantilla no inventa una escena con una cifra."
            if lang == "es"
            else "The simulation produced no counts, so this template does not invent a scene that contains a figure."
        )
        title = "Año 2050, sin cifras" if lang == "es" else "Year 2050, no figures"
    else:
        mean = format_count(float(spread["mean"]))
        std = format_count(float(spread["std"]))
        low = format_count(float(spread["min"]))
        high = format_count(float(spread["max"]))
        if lang == "es":
            title = "Año 2050, una viñeta de ficción"
            scene = (
                f"En un cuaderno imaginario de un aula, alguien anota que {species} en {circuit} cerró las corridas "
                f"con media {mean} (desviación {std}, mínimo {low}, máximo {high}). "
                "La escena inventada es solo esa anotación junto al archivo de la simulación. "
                "Los números de la frase son los de la simulación de arriba."
            )
        else:
            title = "Year 2050, a fiction vignette"
            scene = (
                f"In an imaginary classroom notebook, someone writes that {species} in {circuit} finished the runs "
                f"at mean {mean} (standard deviation {std}, minimum {low}, maximum {high}). "
                "The invented scene is only that note next to the simulation file. "
                "The figures in the sentence are the ones from the simulation above."
            )
    return {"title": title, "scene": scene, "assumptions": assumptions, "disclaimer": disclaimer}


def ai_literacy(lang: str = "en") -> Dict[str, object]:
    if lang == "es":
        return {
            "title": "Qué hace la automatización de este motor",
            "does": [
                "El motor expone ODE y Gillespie SSA locales. Una semilla fija puede repetir una trayectoria.",
                "Otros análisis (compilador de secuencias, FBA, pliegue) dependen de módulos opcionales y se niegan si faltan.",
            ],
            "does_not": [
                "Estas rutas de la guía no llaman a un modelo de lenguaje.",
                "Una corrida SSA no decide si un diseño es seguro, legal o cierto en una célula.",
            ],
            "human": "Una persona tiene que leer los supuestos y el resultado antes de tratar la salida como una decisión de diseño.",
        }
    return {
        "title": "What this engine's automation does",
        "does": [
            "The engine exposes local ODE and Gillespie SSA. A fixed seed can repeat a trajectory.",
            "Other analyses (sequence compile, FBA, folding) depend on optional modules and refuse when those are missing.",
        ],
        "does_not": [
            "These guide routes do not call a language model.",
            "An SSA run does not decide whether a design is safe, legal, or true in a cell.",
        ],
        "human": "A person has to read the assumptions and the result before treating the output as a design decision.",
    }
