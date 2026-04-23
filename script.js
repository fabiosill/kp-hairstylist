/* ══════════════════════════════════════════════════════════════════
   KLEBER PINTO — SALÃO DE BELEZA E BARBEARIA
   script.js — Lógica completa do chatbot de agendamento

   ┌──────────────────────────────────────────────────────────────┐
   │  INTEGRAÇÕES QUE VOCÊ PRECISA CONFIGURAR:                    │
   │                                                              │
   │  1. GOOGLE CALENDAR API → seção "CONFIGURAÇÃO GOOGLE CAL"   │
   │  2. MYSQL / BACKEND API → seção "CONFIGURAÇÃO MYSQL / API"  │
   └──────────────────────────────────────────────────────────────┘
════════════════════════════════════════════════════════════════════ */


/* ╔══════════════════════════════════════════════════════════════╗
   ║                                                              ║
   ║   1. CONFIGURAÇÃO — GOOGLE CALENDAR API                      ║
   ║                                                              ║
   ║   Acesse: https://console.cloud.google.com                   ║
   ║   → Crie um projeto                                          ║
   ║   → Habilite "Google Calendar API"                           ║
   ║   → Crie credenciais → API Key (para leitura pública)        ║
   ║      OU OAuth 2.0 Client ID (para criação de eventos)        ║
   ║                                                              ║
   ╚══════════════════════════════════════════════════════════════╝ */

const GOOGLE_CALENDAR_CONFIG = {
  API_KEY:      'COLE_AQUI_SUA_API_KEY_DO_GOOGLE',       // ← SUA API KEY
  CLIENT_ID:    'COLE_AQUI_SEU_CLIENT_ID_OAUTH',         // ← SEU CLIENT ID (OAuth)
  CALENDAR_ID:  'COLE_AQUI_O_ID_DO_CALENDARIO',          // ← Ex: "primary" ou email do calendário
  DISCOVERY_DOC: 'https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest',
  SCOPES:       'https://www.googleapis.com/auth/calendar.events',
};

/* ╔══════════════════════════════════════════════════════════════╗
   ║                                                              ║
   ║   2. CONFIGURAÇÃO — BACKEND / MYSQL                          ║
   ║                                                              ║
   ║   O frontend se comunica com seu backend via API REST.       ║
   ║   Configure o endereço do seu servidor Node.js / PHP / etc.  ║
   ║                                                              ║
   ║   Exemplo de arquivo backend (Node.js + MySQL):              ║
   ║   ─────────────────────────────────────────────────────────  ║
   ║   const mysql = require('mysql2');                           ║
   ║   const db = mysql.createConnection({                        ║
   ║     host:     'localhost',          // ← seu host MySQL      ║
   ║     user:     'root',              // ← seu usuário MySQL    ║
   ║     password: 'SUA_SENHA',         // ← sua senha MySQL      ║
   ║     database: 'barbearia_kp',      // ← nome do seu banco    ║
   ║   });                                                        ║
   ║                                                              ║
   ╚══════════════════════════════════════════════════════════════╝ */

const API_CONFIG = {
  BASE_URL: 'http://localhost:3001/api',  // ← URL DO SEU BACKEND
  //
  // Endpoints esperados pelo sistema:
  //   GET  /api/services              → lista de serviços
  //   GET  /api/barbers               → lista de barbeiros/profissionais
  //   GET  /api/appointments/slots    → horários disponíveis
  //   POST /api/appointments          → criar agendamento
  //
  // Quando seu backend estiver pronto, defina USE_MOCK_DATA = false
  USE_MOCK_DATA: true,  // ← mude para false quando conectar o backend real
};


/* ══════════════════════════════════════════════════════════════
   DADOS MOCK (usados enquanto USE_MOCK_DATA = true)
   Quando conectar o MySQL, estes dados virão do banco
════════════════════════════════════════════════════════════════ */
const MOCK_SERVICES = [
  { id: 1, name: 'Corte de Cabelo',      price: 45,  duration: 30, icon: '✂️' },
  { id: 2, name: 'Barba',               price: 35,  duration: 30, icon: '🪒' },
  { id: 3, name: 'Corte + Barba',       price: 70,  duration: 60, icon: '💈' },
  { id: 4, name: 'Escova / Babyliss',   price: 50,  duration: 30, icon: '💨' },
  { id: 5, name: 'Hidratação',          price: 60,  duration: 45, icon: '💧' },
  { id: 6, name: 'Progressiva',         price: 130, duration: 90, icon: '🌊' },
];

const MOCK_BARBERS = [
  { id: 1, name: 'Kleber Pinto',  specialty: 'Dono · Especialista em transformações', icon: '👑', rating: '5.0' },
  { id: 2, name: 'Marcus Silva',  specialty: 'Barba & degradê',                        icon: '✂️', rating: '4.9' },
  { id: 3, name: 'Diego Costa',   specialty: 'Cortes clássicos & alisamentos',          icon: '💈', rating: '4.8' },
];

// Agendamentos simulados (barbeiro → [{date, time}])
// Quando conectar MySQL, virá do banco via API
const MOCK_BOOKED = {
  1: [
    { date: getDateIso(1), time: '09:00' },
    { date: getDateIso(1), time: '10:00' },
    { date: getDateIso(2), time: '14:00' },
  ],
  2: [
    { date: getDateIso(1), time: '11:00' },
    { date: getDateIso(3), time: '10:30' },
  ],
  3: [],
};


/* ══════════════════════════════════════════════════════════════
   ESTADO DA SESSÃO
════════════════════════════════════════════════════════════════ */
let state = {
  step:     0,
  service:  null,
  barber:   null,
  date:     null,
  time:     null,
};

let SERVICES = [];
let BARBERS  = [];

const STEPS = ['Início', 'Serviço', 'Profissional', 'Data', 'Horário', 'Confirmação'];
const TOTAL_STEPS = STEPS.length - 1;


/* ══════════════════════════════════════════════════════════════
   FUNÇÕES DE INTEGRAÇÃO COM BACKEND (MySQL)
════════════════════════════════════════════════════════════════ */

/**
 * Carrega serviços — do backend MySQL ou dos dados mock
 */
async function loadServices() {
  if (API_CONFIG.USE_MOCK_DATA) {
    return MOCK_SERVICES;
  }
  // ── INTEGRAÇÃO MYSQL: busca serviços do banco via API ──────────
  // SQL equivalente: SELECT * FROM services WHERE active = 1 ORDER BY price
  const res = await fetch(`${API_CONFIG.BASE_URL}/services`);
  if (!res.ok) throw new Error('Falha ao carregar serviços');
  return await res.json();
}

/**
 * Carrega barbeiros — do backend MySQL ou dos dados mock
 */
async function loadBarbers() {
  if (API_CONFIG.USE_MOCK_DATA) {
    return MOCK_BARBERS;
  }
  // ── INTEGRAÇÃO MYSQL: busca barbeiros do banco via API ─────────
  // SQL equivalente: SELECT * FROM barbers WHERE active = 1 ORDER BY name
  const res = await fetch(`${API_CONFIG.BASE_URL}/barbers`);
  if (!res.ok) throw new Error('Falha ao carregar profissionais');
  return await res.json();
}

/**
 * Busca horários disponíveis — respeita agendamentos do MySQL
 */
async function fetchAvailableSlots(barberId, dateIso, durationMin) {
  if (API_CONFIG.USE_MOCK_DATA) {
    return getMockSlots(barberId, dateIso, durationMin);
  }
  // ── INTEGRAÇÃO MYSQL: horários livres calculados pelo backend ──
  // Backend deve consultar: SELECT appt_time, ends_at FROM appointments
  //   WHERE barber_id = ? AND appt_date = ? AND status != 'cancelled'
  const url = `${API_CONFIG.BASE_URL}/appointments/slots`
    + `?barberId=${barberId}&date=${dateIso}&durationMin=${durationMin}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Falha ao buscar horários');
  const data = await res.json();
  return data.slots;
}

/**
 * Cria agendamento — salva no MySQL e no Google Calendar
 */
async function createAppointment() {
  const payload = {
    barberId:  state.barber.id,
    serviceId: state.service.id,
    date:      state.date,
    time:      state.time,
  };

  let apptId = null;

  if (!API_CONFIG.USE_MOCK_DATA) {
    // ── INTEGRAÇÃO MYSQL: salva agendamento no banco ────────────
    // SQL equivalente:
    //   INSERT INTO appointments (barber_id, service_id, appt_date, appt_time, ends_at, status)
    //   VALUES (?, ?, ?, ?, ?, 'confirmed')
    const res = await fetch(`${API_CONFIG.BASE_URL}/appointments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Erro ao criar agendamento');
    }
    const appt = await res.json();
    apptId = appt.id;
  } else {
    // Simulação local
    const booked = MOCK_BOOKED[state.barber.id] || [];
    booked.push({ date: state.date, time: state.time });
    MOCK_BOOKED[state.barber.id] = booked;
    apptId = 'MOCK-' + Date.now();
  }

  // ── INTEGRAÇÃO GOOGLE CALENDAR: cria evento no calendário ──────
  // Descomente e configure quando quiser ativar o Google Calendar
  // await createGoogleCalendarEvent(apptId);

  return apptId;
}


/* ══════════════════════════════════════════════════════════════
   FUNÇÃO GOOGLE CALENDAR
   (Descomentar quando configurar as credenciais acima)
════════════════════════════════════════════════════════════════ */

/*
async function createGoogleCalendarEvent(apptId) {
  // ── PASSO 1: Inicializar a API do Google ─────────────────────
  // Certifique-se de ter o script do Google carregado no HTML:
  // <script src="https://apis.google.com/js/api.js"></script>

  await new Promise(resolve => gapi.load('client:auth2', resolve));

  await gapi.client.init({
    apiKey:      GOOGLE_CALENDAR_CONFIG.API_KEY,
    clientId:    GOOGLE_CALENDAR_CONFIG.CLIENT_ID,
    discoveryDocs: [GOOGLE_CALENDAR_CONFIG.DISCOVERY_DOC],
    scope:       GOOGLE_CALENDAR_CONFIG.SCOPES,
  });

  // ── PASSO 2: Login do usuário (se necessário) ─────────────────
  if (!gapi.auth2.getAuthInstance().isSignedIn.get()) {
    await gapi.auth2.getAuthInstance().signIn();
  }

  // ── PASSO 3: Montar o evento ──────────────────────────────────
  const [hh, mm] = state.time.split(':').map(Number);
  const endMin   = hh * 60 + mm + state.service.duration;
  const endHH    = String(Math.floor(endMin / 60)).padStart(2, '0');
  const endMM    = String(endMin % 60).padStart(2, '0');

  const event = {
    summary:     `${state.service.name} — Kleber Pinto Barbearia`,
    description: `Profissional: ${state.barber.name}\nServiço: ${state.service.name}\nID: ${apptId}`,
    location:    'Kleber Pinto Salão de Beleza e Barbearia',
    start: {
      dateTime: `${state.date}T${state.time}:00`,
      timeZone: 'America/Sao_Paulo',
    },
    end: {
      dateTime: `${state.date}T${endHH}:${endMM}:00`,
      timeZone: 'America/Sao_Paulo',
    },
    reminders: {
      useDefault: false,
      overrides: [
        { method: 'popup', minutes: 60 },
        { method: 'email', minutes: 1440 }, // 24h antes
      ],
    },
  };

  // ── PASSO 4: Inserir no Google Calendar ───────────────────────
  await gapi.client.calendar.events.insert({
    calendarId: GOOGLE_CALENDAR_CONFIG.CALENDAR_ID,
    resource:   event,
  });

  console.log('✅ Evento criado no Google Calendar');
}
*/


/* ══════════════════════════════════════════════════════════════
   LÓGICA DE SLOTS (MOCK)
════════════════════════════════════════════════════════════════ */
function getMockSlots(barberId, dateIso, durationMin) {
  const START    = 9 * 60;
  const END      = 19 * 60;
  const INTERVAL = 30;
  const booked   = (MOCK_BOOKED[barberId] || []).filter(b => b.date === dateIso);

  const toMin = t => {
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
  };

  const ranges = booked.map(b => ({
    start: toMin(b.time),
    end:   toMin(b.time) + durationMin,
  }));

  const slots = [];
  for (let t = START; t + durationMin <= END; t += INTERVAL) {
    const slotEnd = t + durationMin;
    const conflict = ranges.some(r => t < r.end && slotEnd > r.start);
    if (!conflict) {
      slots.push(`${String(Math.floor(t/60)).padStart(2,'0')}:${String(t%60).padStart(2,'0')}`);
    }
  }
  return slots;
}


/* ══════════════════════════════════════════════════════════════
   UTILITÁRIOS
════════════════════════════════════════════════════════════════ */
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function fmtPrice(v) { return `R$ ${v.toFixed(2).replace('.', ',')}` }
function fmtDur(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min/60), m = min%60;
  return m ? `${h}h ${m}min` : `${h}h`;
}

function getDateIso(daysFromNow) {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  return d.toISOString().slice(0, 10);
}

function getNextDays(n) {
  const days   = [];
  const names  = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  const months = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const today  = new Date();
  let count = 0;

  for (let i = 1; days.length < n && count < 30; i++, count++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    if (d.getDay() === 0) continue; // sem domingo
    days.push({
      label:  days.length === 0 ? 'Amanhã' : names[d.getDay()],
      dayNum: d.getDate(),
      month:  months[d.getMonth()],
      iso:    d.toISOString().slice(0, 10),
    });
  }
  return days;
}


/* ══════════════════════════════════════════════════════════════
   ENGINE DE RENDERIZAÇÃO DO CHAT
════════════════════════════════════════════════════════════════ */
function updateProgress() {
  const pct = Math.round((state.step / TOTAL_STEPS) * 100);
  document.getElementById('progressFill').style.width = pct + '%';
  document.getElementById('progressStep').textContent  = STEPS[state.step] || 'Concluído';
  document.getElementById('progressPct').textContent   = pct + '%';
}

function scrollBottom() {
  setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 80);
}

function disableAllButtons() {
  document.querySelectorAll('.opt-btn').forEach(b => {
    b.disabled = true;
  });
}

async function showTyping(ms = 900) {
  const chat = document.getElementById('chat');
  const el = document.createElement('div');
  el.className = 'typing';
  el.id = 'typing-indicator';
  el.innerHTML = `<div class="typing-dots"><span></span><span></span><span></span></div>`;
  chat.appendChild(el);
  scrollBottom();
  await sleep(ms);
  el.remove();
}

function avatarHtml() {
  // ─── Logo do bot = logo da barbearia ───────────────────────────
  // Altere o src caso mova a logo para uma pasta assets/
  return `
    <div class="avatar">
      <img
        src="Captura_de_tela_2026-04-23_154710.png"
        alt="KP"
        onerror="this.parentElement.outerHTML='<div class=\\'avatar-fallback\\'>KP</div>'"
      />
    </div>`;
}

function appendBlock(html) {
  return new Promise(resolve => {
    const chat  = document.getElementById('chat');
    const block = document.createElement('div');
    block.className = 'msg-block';
    block.innerHTML = html;
    chat.appendChild(block);
    scrollBottom();
    resolve(block);
  });
}

function appendUserChoice(label) {
  return appendBlock(`
    <div class="msg-row user-row">
      <div class="bubble user-bubble">${label}</div>
    </div>`);
}

function botBubble(text) {
  return `
    <div class="msg-row">
      ${avatarHtml()}
      <div class="bubble">${text}</div>
    </div>`;
}


/* ══════════════════════════════════════════════════════════════
   FLUXO DO CHATBOT
════════════════════════════════════════════════════════════════ */

async function startFlow() {
  // Reset
  state = { step: 0, service: null, barber: null, date: null, time: null };
  document.getElementById('chat').innerHTML = '';
  updateProgress();

  // Carrega dados (MySQL ou mock)
  try {
    [SERVICES, BARBERS] = await Promise.all([loadServices(), loadBarbers()]);
  } catch (err) {
    console.error('Erro ao carregar dados:', err);
    SERVICES = MOCK_SERVICES;
    BARBERS  = MOCK_BARBERS;
  }

  await showTyping(700);
  await appendBlock(botBubble(
    `Olá! Seja muito bem-vindo ao <strong>Kleber Pinto</strong> — Salão de Beleza e Barbearia. ✨<br>
     Vou te ajudar a agendar seu horário de forma rápida e fácil!`
  ));

  await sleep(350);
  await appendBlock(botBubble(`Qual serviço você deseja hoje?`));
  await renderServices();
}

/* ─── SERVIÇOS ─── */
async function renderServices() {
  state.step = 1; updateProgress();
  const btns = SERVICES.map(s => `
    <button class="opt-btn service-btn" onclick="pickService(${s.id})">
      <span class="svc-name">${s.icon} ${s.name}</span>
      <span class="price">${fmtPrice(s.price)}</span>
      <span class="duration">⏱ ${fmtDur(s.duration)}</span>
    </button>`).join('');
  await appendBlock(`<div class="options-grid">${btns}</div>`);
}

async function pickService(id) {
  state.service = SERVICES.find(s => s.id === id);
  disableAllButtons();
  await appendUserChoice(`${state.service.icon} ${state.service.name} — ${fmtPrice(state.service.price)}`);
  await showTyping();
  await appendBlock(botBubble(`Excelente escolha! 👌 Agora selecione o profissional:`));
  await renderBarbers();
}

/* ─── BARBEIROS ─── */
async function renderBarbers() {
  state.step = 2; updateProgress();
  const btns = BARBERS.map(b => `
    <button class="opt-btn barber-btn" onclick="pickBarber(${b.id})">
      <div class="barber-ava">${b.icon}</div>
      <div class="barber-info">
        <strong>${b.name}</strong>
        <small>${b.specialty}</small>
        <small class="rating">★ ${b.rating}</small>
      </div>
    </button>`).join('');
  await appendBlock(`<div class="options-grid">${btns}</div>`);
}

async function pickBarber(id) {
  state.barber = BARBERS.find(b => b.id === id);
  disableAllButtons();
  await appendUserChoice(`${state.barber.icon} ${state.barber.name}`);
  await showTyping();
  await appendBlock(botBubble(`<strong>${state.barber.name}</strong> está disponível! Qual data prefere?`));
  await renderDates();
}

/* ─── DATAS ─── */
async function renderDates() {
  state.step = 3; updateProgress();
  const days = getNextDays(7);
  const btns = days.map(d => `
    <button class="opt-btn date-btn" onclick="pickDate('${d.iso}', '${d.label} ${d.dayNum}/${d.month}')">
      <span class="day-name">${d.label}</span>
      <span class="day-num">${d.dayNum}</span>
      <span class="month">${d.month}</span>
    </button>`).join('');
  await appendBlock(`<div class="options-grid">${btns}</div>`);
}

async function pickDate(iso, label) {
  state.date = iso;
  disableAllButtons();
  await appendUserChoice(`📅 ${label}`);
  await showTyping(1000);

  let slots;
  try {
    slots = await fetchAvailableSlots(state.barber.id, iso, state.service.duration);
  } catch (err) {
    slots = [];
    console.error('Erro ao buscar slots:', err);
  }

  if (slots.length === 0) {
    await appendBlock(botBubble(
      `Infelizmente não há horários disponíveis nessa data com <strong>${state.barber.name}</strong>. 
       Por favor, escolha outra data:`
    ));
    await renderDates();
    return;
  }

  await appendBlock(botBubble(
    `Horários disponíveis em <strong>${label}</strong> com ${state.barber.name}:`
  ));
  await renderTimes(slots);
}

/* ─── HORÁRIOS ─── */
async function renderTimes(slots) {
  state.step = 4; updateProgress();
  const btns = slots.map(t => `
    <button class="opt-btn time-btn" onclick="pickTime('${t}')">
      <span>${t}</span>
    </button>`).join('');
  await appendBlock(`<div class="options-grid">${btns}</div>`);
}

async function pickTime(time) {
  state.time = time;
  disableAllButtons();
  await appendUserChoice(`🕐 ${time}`);
  await showTyping();
  await appendBlock(botBubble(`Perfeito! Confira o resumo antes de confirmar:`));
  await renderConfirmation();
}

/* ─── CONFIRMAÇÃO ─── */
async function renderConfirmation() {
  state.step = 5; updateProgress();

  const [y, m, d] = state.date.split('-');
  const dateDisplay = `${d}/${m}/${y}`;

  const [hh, mm] = state.time.split(':').map(Number);
  const endMin   = hh * 60 + mm + state.service.duration;
  const endTime  = `${String(Math.floor(endMin/60)).padStart(2,'0')}:${String(endMin%60).padStart(2,'0')}`;

  const summary = `
    <div class="summary-card">
      <div class="summary-title">Resumo do Agendamento</div>
      <div class="row">
        <span class="label">Serviço</span>
        <span class="val">${state.service.icon} ${state.service.name}</span>
      </div>
      <div class="row">
        <span class="label">Profissional</span>
        <span class="val">${state.barber.icon} ${state.barber.name}</span>
      </div>
      <hr>
      <div class="row">
        <span class="label">Data</span>
        <span class="val">📅 ${dateDisplay}</span>
      </div>
      <div class="row">
        <span class="label">Horário</span>
        <span class="val">🕐 ${state.time} – ${endTime}</span>
      </div>
      <div class="row">
        <span class="label">Duração</span>
        <span class="val">⏱ ${fmtDur(state.service.duration)}</span>
      </div>
      <hr>
      <div class="row">
        <span class="label">Total</span>
        <span class="val gold">${fmtPrice(state.service.price)}</span>
      </div>
    </div>`;

  await appendBlock(`
    <div class="msg-row">
      ${avatarHtml()}
      <div style="flex:1">${summary}</div>
    </div>
    <div class="options-grid">
      <button class="opt-btn confirm wide" onclick="confirmBooking()">
        <span>✦ Confirmar Agendamento</span>
      </button>
      <button class="opt-btn cancel wide" onclick="cancelBooking()">
        <span>↩ Cancelar e recomeçar</span>
      </button>
    </div>`);
}

/* ─── CONFIRMAR ─── */
async function confirmBooking() {
  disableAllButtons();
  await appendUserChoice('✦ Confirmado!');
  await showTyping(1200);

  try {
    await createAppointment();
  } catch (err) {
    await appendBlock(botBubble(
      `Ops! Ocorreu um erro ao salvar: <strong>${err.message}</strong><br>
       Por favor, tente novamente.`
    ));
    return;
  }

  const [y, m, d] = state.date.split('-');
  const calNote = API_CONFIG.USE_MOCK_DATA
    ? '📅 Configure o Google Calendar para receber lembretes automáticos'
    : '📅 Evento adicionado ao Google Calendar';

  await appendBlock(`
    <div class="msg-row">
      ${avatarHtml()}
      <div class="success-banner" style="flex:1">
        <span class="icon">✨</span>
        <h3>Agendamento Confirmado!</h3>
        <p>
          ${state.service.name} com ${state.barber.name}<br>
          ${d}/${m}/${y} · das ${state.time} às
          ${(() => {
            const [hh,mm] = state.time.split(':').map(Number);
            const e = hh*60+mm+state.service.duration;
            return `${String(Math.floor(e/60)).padStart(2,'0')}:${String(e%60).padStart(2,'0')}`;
          })()}
          · ${fmtPrice(state.service.price)}
        </p>
        <div class="cal-note">📅 ${calNote}</div>
        <p style="margin-top:12px;font-size:11px;">
          Aguardamos você! Chegue alguns minutinhos antes. 🙏
        </p>
      </div>
    </div>`);

  scrollBottom();
}

/* ─── CANCELAR ─── */
async function cancelBooking() {
  disableAllButtons();
  await appendUserChoice('↩ Cancelar');
  await showTyping(600);
  await appendBlock(botBubble(`Sem problemas! Vamos começar novamente. 😊`));
  await sleep(500);
  startFlow();
}

/* ─── REINICIAR ─── */
function restartFlow() { startFlow(); }


/* ══════════════════════════════════════════════════════════════
   INICIALIZAÇÃO
════════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', startFlow);
