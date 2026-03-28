# SAP Training Coach — Aymax

Application React + Node.js déployée sur SAP BTP Cloud Foundry.

## Architecture

```
sap-coach-app/
├── server.js          # Backend Express — proxy Anthropic API + XLSX
├── src/               # React frontend
│   ├── App.tsx        # Routing principal
│   ├── components/
│   │   ├── Layout.tsx          # Header/Footer Aymax
│   │   └── ChatInterface.tsx   # Interface de chat réutilisable (SSE streaming)
│   ├── pages/
│   │   ├── Home.tsx                    # Accueil + catalogue
│   │   ├── CoachParcours.tsx           # Agent 1 — Parcours personnalisé
│   │   ├── ExpertSAP.tsx               # Agent 2 — Questions SAP
│   │   └── SurveillantCertification.tsx # Agent 3 — Surveillance examen
│   └── styles/global.css               # Thème Aymax (bleu #003087 + jaune #FFD700)
├── manifest.yml       # BTP Cloud Foundry
└── package.json
```

## Démarrage local

```bash
# 1. Installer les dépendances
npm install

# 2. Configurer les variables
cp .env.example .env
# Editer .env : ajouter ANTHROPIC_API_KEY

# 3. Build React
npm run build

# 4. Démarrer le serveur
npm start
# → http://localhost:3001
```

## Déploiement BTP Cloud Foundry

```bash
# Build d'abord
npm run build

# Configurer la clé API dans BTP
cf set-env sap-coach-app ANTHROPIC_API_KEY "sk-ant-..."

# Déployer
cf push

# Vérifier
cf logs sap-coach-app --recent
```

## Variables d'environnement

| Variable | Description | Défaut |
|---|---|---|
| `ANTHROPIC_API_KEY` | Clé API Anthropic | (requis) |
| `SUIVI_PATH` | Chemin vers les fichiers XLSX | `../Suivi` |
| `PORT` | Port serveur | `3001` |

## Agents IA

| Agent | Route | Modèle | Rôle |
|---|---|---|---|
| Coach Parcours | `/coach` | claude-opus-4-6 | Parcours personnalisé + suivi XLSX |
| Expert SAP | `/expert` | claude-opus-4-6 | Questions SAP tous modules |
| Surveillant | `/certification` | claude-opus-4-6 | Surveillance QCM, aucune aide réponses |
