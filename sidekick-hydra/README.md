# Sidekick Hydra — Projektübersicht

Adoptierbare Sidekicks für getsidekick.tech: ein Modell-Körper, viele Köpfe.
Ziel: Adoptierbare Sidekicks für getsidekick.tech, lokal beim Nutzer,
auf **Qwen4-35B-A3B-Uncensored** (Apache 2.0) + pro Sidekick ein kleiner LoRA-Adapter.

## Architektur

```
Nutzer-PC
├── Base-GGUF (1× laden, ~20–30 GB, aus integriertem Store)
│   └── z. B. Qwen4-35B-A3B-Uncensored, IQ2_XXS–Q4_K_M je nach RAM
├── Adapter-GGUF pro Sidekick (je ~100–500 MB, aus integriertem Store)
│   ├── 01-basis-sidekick.gguf   ← PILOT (dieses Projekt)
│   ├── später: nova.gguf, orion.gguf, patch.gguf, spark.gguf, zen.gguf
└── llama-server --lora <adapter>   (ein Server pro aktivem Sidekick / Port)
    └── App spricht OpenAI-kompatibel (bestehender Provider reicht)
```

Warum so und nicht anders:
- **LoRA statt Full-GGUF pro Sidekick:** 30 GB × N Downloads wären inakzeptabel;
  Adapter sind klein und versionierbar.
- **Uncensored-Basis + Nachladung im integrierten Store:** Das Microsoft-Store-Paket
  enthält kein Modell → kein Store-Policy-Problem. Der Download ist Nutzerentscheidung
  (wie bei Ollama-Modellen). Moderation bleibt Aufgabe der App-Schicht.
- **Basis-Sidekick zuerst:** App-Wissen + Selbstbild + Ton werden einmal trainiert;
  Rollen-Sidekicks erben später Datensatz + Methode (ggf. als weiterer LoRA).

## Pipeline pro Sidekick

1. Persona-Spec (`basis-sidekick/PERSONA.md`)
2. Seed-Datensatz (DE, `dataset_seed.jsonl`) → synthetisch erweitern (500–2000 Beispiele)
3. Training auf Cloud-GPU (Unsloth, `train_unsloth_qwen4.py`) → GGUF-Adapter-Export
4. Eval: Identitäts- + Funktions-Tests (Sidekick kennt App-Features, bleibt in Rolle)
5. Publish in integrierten Store + App-Integration (`SERVING.md`)

## Lizenz

- Basis: Qwen4 Apache 2.0 → LoRAs sind Bearbeitungen: Lizenz beilegen,
  Herkunft nennen, Änderungen kennzeichnen. Kommerziell OK.
- Persona-Texte/Datensätze: eigene Schöpfung, Lizenz nach Wahl (Empfehlung: CC-BY-SA
  für Daten, Apache 2.0 für Code/Adapter-Configs).
