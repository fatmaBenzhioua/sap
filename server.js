const express = require('express');
const cors = require('cors');
const path = require('path');
const OpenAI = require('openai');
const XLSX = require('xlsx');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3001;

// OpenAI client
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// IDs des Assistants créés dans OpenAI platform
// Généré par : node setup-agents.js
const ASSISTANT_IDS = {
  coach: process.env.OPENAI_ASSISTANT_COACH_ID,
  expert: process.env.OPENAI_ASSISTANT_EXPERT_ID,
  surveillant: process.env.OPENAI_ASSISTANT_SURVEILLANT_ID,
};

// XLSX path
const SUIVI_PATH = process.env.SUIVI_PATH || path.join(__dirname, '..', 'Suivi');

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ─── XLSX HELPERS ─────────────────────────────────────────────────────────────

function readCatalog() {
  try {
    const filePath = path.join(SUIVI_PATH, 'Training_Catalog.xlsx');
    if (!fs.existsSync(filePath)) return [];
    const wb = XLSX.readFile(filePath);
    const ws = wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json(ws);
  } catch (e) {
    console.error('Error reading catalog:', e.message);
    return [];
  }
}

function readProgress() {
  try {
    const filePath = path.join(SUIVI_PATH, 'training_progress.xlsx');
    if (!fs.existsSync(filePath)) return [];
    const wb = XLSX.readFile(filePath);
    const ws = wb.Sheets[wb.SheetNames[0]];
    return XLSX.utils.sheet_to_json(ws);
  } catch (e) {
    console.error('Error reading progress:', e.message);
    return [];
  }
}

function updateProgress(consultantId, courseId, status, score = null) {
  try {
    const filePath = path.join(SUIVI_PATH, 'training_progress.xlsx');
    let data = readProgress();
    const now = new Date().toISOString().split('T')[0];
    const existing = data.findIndex(
      (r) => r.ConsultantID === consultantId && r.CourseID === courseId
    );
    if (existing >= 0) {
      data[existing].Status = status;
      data[existing].UpdateDate = now;
      if (score !== null) data[existing].Score = score;
    } else {
      data.push({ ConsultantID: consultantId, CourseID: courseId, Status: status, Score: score || '', StartDate: now, UpdateDate: now });
    }
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, 'Progress');
    XLSX.writeFile(wb, filePath);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// ─── API ROUTES ───────────────────────────────────────────────────────────────

app.get('/api/catalog', (req, res) => {
  res.json(readCatalog());
});

app.get('/api/progress/:consultantId', (req, res) => {
  const all = readProgress();
  res.json(all.filter((r) => r.ConsultantID === req.params.consultantId));
});

app.post('/api/progress/update', (req, res) => {
  const { consultantId, courseId, status, score } = req.body;
  res.json(updateProgress(consultantId, courseId, status, score));
});

// ─── CHAT — OpenAI Assistants API avec streaming SSE ──────────────────────────
//
// Fonctionnement :
//   1er message : threadId absent → on crée un Thread OpenAI
//   Messages suivants : threadId présent → on continue le même Thread
//
// L'historique de conversation est géré côté OpenAI (dans le Thread).
// On n'envoie que le nouveau message utilisateur.

app.post('/api/chat/:agentType', async (req, res) => {
  const { agentType } = req.params;
  const { message, threadId, consultantContext } = req.body;

  const assistantId = ASSISTANT_IDS[agentType];
  if (!assistantId) {
    return res.status(400).json({ error: `Assistant ID manquant pour : ${agentType}. Lancez setup-agents.js.` });
  }

  // SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  try {
    // 1. Créer ou récupérer le Thread
    let currentThreadId = threadId;
    if (!currentThreadId) {
      const thread = await openai.beta.threads.create();
      currentThreadId = thread.id;
      // Envoyer le threadId au client pour les prochains messages
      res.write(`data: ${JSON.stringify({ type: 'thread', threadId: currentThreadId })}\n\n`);
    }

    // 2. Ajouter le message utilisateur au Thread
    await openai.beta.threads.messages.create(currentThreadId, {
      role: 'user',
      content: message,
    });

    // 3. Construire les instructions contextuelles additionnelles
    let additionalInstructions = '';
    if (consultantContext && Object.keys(consultantContext).some(k => consultantContext[k])) {
      additionalInstructions += `\nCONTEXTE CONSULTANT : ${JSON.stringify(consultantContext)}`;
    }
    if (agentType === 'coach') {
      const catalog = readCatalog();
      if (catalog.length > 0) {
        additionalInstructions += `\nCATALOGUE FORMATION (données réelles) : ${JSON.stringify(catalog)}`;
      }
    }

    // 4. Lancer le Run avec streaming
    const stream = openai.beta.threads.runs.stream(currentThreadId, {
      assistant_id: assistantId,
      ...(additionalInstructions && { additional_instructions: additionalInstructions }),
    });

    // 5. Streamer les deltas de texte vers le client
    stream.on('textDelta', (delta) => {
      if (delta.value) {
        res.write(`data: ${JSON.stringify({ type: 'text', text: delta.value })}\n\n`);
      }
    });

    stream.on('end', () => {
      res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
      res.end();
    });

    stream.on('error', (err) => {
      res.write(`data: ${JSON.stringify({ type: 'error', error: err.message })}\n\n`);
      res.end();
    });

  } catch (err) {
    res.write(`data: ${JSON.stringify({ type: 'error', error: err.message })}\n\n`);
    res.end();
  }
});

// ─── SERVE REACT BUILD ────────────────────────────────────────────────────────

const buildPath = path.join(__dirname, 'build');
if (fs.existsSync(buildPath)) {
  app.use(express.static(buildPath));
  app.get('*', (req, res) => {
    res.sendFile(path.join(buildPath, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`SAP Coach server running on port ${PORT}`);
  console.log(`Assistants: coach=${ASSISTANT_IDS.coach} | expert=${ASSISTANT_IDS.expert} | surveillant=${ASSISTANT_IDS.surveillant}`);
});
