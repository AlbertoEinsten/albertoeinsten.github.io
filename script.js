// Array de tarefas carregado do localStorage ou vazio
let tasks = JSON.parse(localStorage.getItem('my_tasks')) || [
    { text: "Comprar pão na padaria", completed: false },
    { text: "Estudar APIs HTML5", completed: true }
];

function renderTasks() {
    const container = document.getElementById('task-list-container');
    container.innerHTML = '';
    
    tasks.forEach((task, index) => {
        const card = document.createElement('div');
        card.className = 'task-card';
        card.innerHTML = `
            <input type="checkbox" ${task.completed ? 'checked' : ''} onchange="toggleTask(${index})">
            <span style="${task.completed ? 'text-decoration: line-through; opacity: 0.6;' : ''}">${task.text}</span>
        `;
        container.appendChild(card);
    });
}

function saveAndRender() {
    localStorage.setItem('my_tasks', JSON.stringify(tasks));
    renderTasks();
}

function addNewTask() {
    const text = prompt("Digite a nova tarefa:");
    if (text && text.trim() !== "") {
        tasks.push({ text: text.trim(), completed: false });
        saveAndRender();
    }
}

function toggleTask(index) {
    tasks[index].completed = !tasks[index].completed;
    
    // 1. API DE VIBRAÇÃO: vibra 100ms ao marcar/desmarcar
    if ("vibrate" in navigator) {
        navigator.vibrate(100);
    }

    saveAndRender();
}

// 2. API DE SÍNTESE DE VOZ (SpeechSynthesis API)
function readTasksVoice() {
    if (!("speechSynthesis" in window)) {
        alert("Seu navegador não suporta síntese de voz.");
        return;
    }
    const pending = tasks.filter(t => !t.completed).map(t => t.text).join(", ");
    const speechText = pending ? `Você tem pendente: ${pending}` : "Parabéns, você não tem tarefas pendentes!";
    
    const utterance = new SpeechSynthesisUtterance(speechText);
    utterance.lang = "pt-BR";
    speechSynthesis.speak(utterance);
}

// 3. API DE NOTIFICAÇÕES (Notifications API)
async function requestNotificationPermission() {
    if (!("Notification" in window)) {
        alert("Este navegador não suporta notificações.");
        return;
    }
    const permission = await Notification.requestPermission();
    if (permission === "granted") {
        new Notification("Pronto!", { body: "As notificações do aplicativo foram ativadas." });
    } else {
        alert("Permissão de notificação negada.");
    }
}

// 4. API DE REDE (Network Information / Status Online/Offline)
function updateNetworkStatus() {
    const statusEl = document.getElementById('network-status');
    if (navigator.onLine) {
        statusEl.textContent = "Online";
        statusEl.style.background = "#eADDFF";
    } else {
        statusEl.textContent = "Offline (Local)";
        statusEl.style.background = "#ffd8e4";
    }
}
window.addEventListener('online', updateNetworkStatus);
window.addEventListener('offline', updateNetworkStatus);

// Inicializa a aplicação na tela
renderTasks();
updateNetworkStatus();