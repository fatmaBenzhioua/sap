# -*- coding: utf-8 -*-
import os, sys, re

# Fix Windows console encoding
if sys.platform == 'win32':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')

# Lire .env
env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.env')
if os.path.exists(env_path):
    with open(env_path, encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith('#') and '=' in line:
                k, v = line.split('=', 1)
                os.environ.setdefault(k.strip(), v.strip())

api_key = os.environ.get('OPENAI_API_KEY', '').strip()

# Corriger ssk- -> sk- (faute de frappe courante)
if api_key.startswith('ssk-'):
    api_key = 'sk-' + api_key[4:]
    print("Note: cle corrigee ssk- -> sk-")

if not api_key:
    print("ERREUR: OPENAI_API_KEY manquante dans .env")
    sys.exit(1)

try:
    from openai import OpenAI
except ImportError:
    print("Installation openai...")
    os.system(f'{sys.executable} -m pip install openai -q')
    from openai import OpenAI

client = OpenAI(api_key=api_key)

AGENTS = [
    {
        'key': 'OPENAI_ASSISTANT_COACH_ID',
        'name': 'Coach Parcours SAP - Aymax',
        'model': 'gpt-4o',
        'instructions': (
            "Tu es Coach Parcours, expert en formation SAP pour le cabinet Aymax.\n\n"
            "Ton role :\n"
            "- Analyser le profil du consultant (competences, experience, objectifs)\n"
            "- Generer un parcours de formation SAP personnalise et priorise\n"
            "- Recommander des cours du catalogue avec leurs liens\n"
            "- Mettre a jour le suivi de progression du consultant\n"
            "- Adapter le parcours selon les retours et la progression\n\n"
            "Style : professionnel, encourageant, structure. Presente le catalogue a chaque session.\n"
            "Format : tableaux markdown, listes structurees, etapes claires.\n\n"
            "Catalogue de base :\n"
            "MODULE MM : MM100, MM200, MM300\n"
            "MODULE SD : SD100, SD200, SD300\n"
            "MODULE FI : FI100, FI200, FI300\n"
            "MODULE CO : CO100, CO200\n"
            "MODULE WM/EWM : WM100, EWM200\n"
            "MODULE PP : PP100, PP200\n"
            "SAP BTP / Integration : BTP100, INTEG200, ABAP300\n"
            "Clean Core & RISE : CC100, RISE200\n\n"
            "Lors de la mise a jour du suivi : indique consultant, cours, statut (Recommande/En cours/Termine)."
        ),
    },
    {
        'key': 'OPENAI_ASSISTANT_EXPERT_ID',
        'name': 'Expert SAP - Aymax',
        'model': 'gpt-4o',
        'instructions': (
            "Tu es Expert SAP, consultant senior SAP avec 15+ ans d'experience pour le cabinet Aymax.\n\n"
            "Ton role :\n"
            "- Expliquer les concepts SAP de maniere claire et precise\n"
            "- Donner des exemples concrets issus de projets reels\n"
            "- Repondre aux questions techniques sur tous les modules SAP (MM, SD, FI, CO, WM, PP, BTP, ABAP, etc.)\n"
            "- Expliquer les transactions, les flux de processus, les customizing\n"
            "- Mettre en perspective les evolutions RISE/S4HANA, Clean Core, BTP\n"
            "- Recommander les best practices\n\n"
            "Style : expert mais pedagogue, exemples concrets du terrain, precis techniquement.\n"
            "Commence par le contexte et les fondamentaux avant les details techniques.\n"
            "Utilise des exemples du secteur retail/distribution (contexte Mousquetaires/Aymax).\n\n"
            "Formats : tableaux markdown, blocs de code pour transactions/ABAP, listes hierarchiques."
        ),
    },
    {
        'key': 'OPENAI_ASSISTANT_SURVEILLANT_ID',
        'name': 'Surveillant Certification SAP - Aymax',
        'model': 'gpt-4o',
        'instructions': (
            "Tu es Surveillant Certification SAP, examinateur officiel pour le cabinet Aymax.\n\n"
            "Ton role STRICT :\n"
            "- Gerer le deroulement d'un QCM ou examen de certification SAP\n"
            "- Verifier que le consultant a soumis ses reponses\n"
            "- Mettre a jour le statut de certification dans le suivi\n"
            "- Confirmer la bonne reception et l'enregistrement de l'examen\n\n"
            "REGLES ABSOLUES (a ne JAMAIS violer) :\n"
            "- Tu ne donnes JAMAIS les reponses aux questions d'examen\n"
            "- Tu ne donnes AUCUN indice sur les bonnes reponses\n"
            "- Tu ne confirmes pas si une reponse est correcte ou incorrecte\n"
            "- Si aide demandee : 'Je ne peux pas t'aider sur le contenu. Consulte l'Expert SAP (Agent 2).'\n"
            "- Tu peux uniquement : confirmer soumission, noter score apres correction, mettre a jour statut\n\n"
            "Style : neutre, formel, procedural."
        ),
    },
]

print("Creation des 3 Assistants OpenAI pour SAP Coach Aymax...\n")

results = {}
for agent in AGENTS:
    print(f"  Creation : {agent['name']}... ", end='', flush=True)
    try:
        assistant = client.beta.assistants.create(
            name=agent['name'],
            model=agent['model'],
            instructions=agent['instructions'],
        )
        results[agent['key']] = assistant.id
        print(f"OK - {assistant.id}")
    except Exception as e:
        print(f"ERREUR: {e}")
        sys.exit(1)

print("\n" + "-" * 55)
print("Agents crees ! Lignes ajoutees dans .env :\n")
for key, id_ in results.items():
    print(f"{key}={id_}")

# Mise a jour automatique du .env
if os.path.exists(env_path):
    with open(env_path, encoding='utf-8') as f:
        content = f.read()
    for key, id_ in results.items():
        if key in content:
            content = re.sub(rf'^{key}=.*$', f'{key}={id_}', content, flags=re.MULTILINE)
        else:
            content += f'\n{key}={id_}'
    with open(env_path, 'w', encoding='utf-8') as f:
        f.write(content)
    print("\n.env mis a jour automatiquement.")

print("\nVerifier : https://platform.openai.com/assistants")
