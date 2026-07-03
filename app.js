import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { 
    getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut 
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { 
    getFirestore, collection, addDoc, query, where, getDocs, doc, 
    updateDoc, deleteDoc, orderBy, serverTimestamp 
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// --- 1. CONFIGURACIÓN E INICIALIZACIÓN ---
const firebaseConfig = {
    apiKey: "AIzaSyCuiF3R47FsjbHcAj4MdVL5GkpxtvwXEIo",
    authDomain: "armariodigitalia.firebaseapp.com",
    projectId: "armariodigitalia",
    storageBucket: "armariodigitalia.firebasestorage.app",
    messagingSenderId: "612106061108",
    appId: "1:612106061108:web:0ec8d16a34c7fbe64e9161"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();

// Estado Global de la App
const AppState = {
    user: null,
    items: [],
    blacklist: [],
    lastOutfit: null,
    isProcessing: false
};

// --- 2. GESTIÓN DEL TEMA ---
const themeManager = {
    init() {
        const saved = localStorage.getItem('app-theme') || 'dark';
        this.apply(saved);
    },
    apply(theme) {
        document.body.classList.remove('light-mode', 'dark-mode');
        document.body.classList.add(`${theme}-mode`);
        localStorage.setItem('app-theme', theme);
    },
    toggle() {
        const current = document.body.classList.contains('dark-mode') ? 'light' : 'dark';
        this.apply(current);
    }
};

// --- 3. UI Y NAVEGACIÓN ---
const uiManager = {
    init() {
        // Enrutador de pestañas de navegación inferior
        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const target = e.currentTarget.dataset.target;
                if (target) this.switchTab(target);
            });
        });

        // Barra de búsqueda en tiempo real
        const searchInput = document.getElementById('search-input');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                const term = e.target.value.toLowerCase();
                const cards = document.querySelectorAll('#garment-container .garment-card');
                cards.forEach(card => {
                    const text = card.innerText.toLowerCase();
                    card.classList.toggle('hidden', !text.includes(term));
                });
            });
        }
    },
    switchTab(tabId) {
        document.querySelectorAll('.app-view').forEach(view => view.classList.add('hidden'));
        const targetView = document.getElementById(tabId);
        if (targetView) targetView.classList.remove('hidden');
        
        document.querySelectorAll('.nav-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.target === tabId);
        });
        
        if (tabId === 'view-armario') dataManager.fetchCloset();
    }
};

// --- 4. MOTOR DE DATOS (CRUD FIREBASE) ---
const dataManager = {
    async saveItem() {
        if (!auth.currentUser || AppState.isProcessing) return;

        // Recolección de datos del HTML actualizado
        const nombre = document.getElementById('input-nombre').value.trim();
        const categoria = document.getElementById('select-categoria').value;
        const color = document.getElementById('color-picker').value;
        const formalidad = parseInt(document.getElementById('range-formalidad').value);
        
        // Obtener el radio button seleccionado para estilo
        const estiloRadio = document.querySelector('input[name="radio-estilo"]:checked');
        const estilo = estiloRadio ? estiloRadio.value : 'Casual';
        
        // Procesar etiquetas (tags)
        const tagsRaw = document.getElementById('input-tags').value;
        const tags = tagsRaw.split(',').map(t => t.trim().toLowerCase()).filter(t => t !== "");

        if (!nombre || !categoria) {
            alert("El nombre y la categoría son obligatorios.");
            return;
        }

        AppState.isProcessing = true;
        const btnSubir = document.getElementById('btn-subir');
        const txtOriginal = btnSubir.innerText;
        btnSubir.innerText = "Guardando...";

        try {
            await addDoc(collection(db, "armarios"), {
                uid: auth.currentUser.uid,
                nombre, categoria, color, formalidad, estilo, tags,
                estado: "Limpio",
                favorito: false,
                createdAt: serverTimestamp()
            });
            
            document.getElementById('form-add-item').reset();
            uiManager.switchTab('view-armario');
        } catch (err) {
            console.error("Error Firebase:", err);
            alert("No se pudo guardar la prenda. Revisa tu conexión.");
        } finally {
            AppState.isProcessing = false;
            btnSubir.innerText = txtOriginal;
        }
    },

    async fetchCloset() {
        if (!auth.currentUser) return;
        try {
            const q = query(
                collection(db, "armarios"), 
                where("uid", "==", auth.currentUser.uid),
                orderBy("createdAt", "desc")
            );
            
            const snap = await getDocs(q);
            const grid = document.getElementById('garment-container');
            if (!grid) return;
            
            grid.innerHTML = "";
            AppState.items = [];

            snap.forEach(docSnap => {
                const item = { id: docSnap.id, ...docSnap.data() };
                AppState.items.push(item);
                this.renderCard(grid, item);
            });

            const statTotal = document.getElementById('stat-total');
            if (statTotal) statTotal.innerText = AppState.items.length;
            
        } catch (err) {
            console.error("Error al cargar armario:", err);
        }
    },

    renderCard(container, p) {
        const card = document.createElement('div');
        card.className = `garment-card ${p.estado === 'Sucio' ? 'is-dirty' : ''}`;
        
        // Estructura adaptada al nuevo CSS e index.html
        card.innerHTML = `
            <div class="card-visual" style="background-color: ${p.color}">
                <button class="btn-fav ${p.favorito ? 'active' : ''}" data-id="${p.id}" data-fav="${p.favorito}">★</button>
            </div>
            <div class="card-content">
                <h3>${p.nombre}</h3>
                <p class="card-sub">${p.categoria} • ${p.estilo}</p>
                <div class="card-tags">
                    ${p.tags ? p.tags.map(t => `<span>${t}</span>`).join('') : ''}
                </div>
            </div>
            <div class="card-footer">
                <button class="btn-action-sm btn-state" data-id="${p.id}" data-status="${p.estado}">
                    ${p.estado === 'Limpio' ? '🧼 Usar' : '🧺 Limpiar'}
                </button>
                <button class="btn-action-sm btn-del" data-id="${p.id}">Borrar</button>
            </div>
        `;
        container.appendChild(card);
    },

    async updateStatus(id, currentStatus) {
        const newStatus = currentStatus === 'Limpio' ? 'Sucio' : 'Limpio';
        await updateDoc(doc(db, "armarios", id), { estado: newStatus });
        this.fetchCloset(); // Refrescar vista
    },

    async toggleFav(id, currentFav) {
        await updateDoc(doc(db, "armarios", id), { favorito: !currentFav });
        this.fetchCloset();
    },

    async deleteItem(id) {
        if (confirm("¿Seguro que deseas eliminar esta prenda permanentemente?")) {
            await deleteDoc(doc(db, "armarios", id));
            this.fetchCloset();
        }
    }
};

// --- 5. MOTOR DE INTELIGENCIA ARTIFICIAL (STYLIST ENGINE) ---
const stylistAI = {
    generate() {
        const resDiv = document.getElementById('ai-result-box');
        resDiv.classList.remove('hidden');
        resDiv.innerHTML = "<div class='ai-loader'>Analizando opciones y clima...</div>";

        // Capturar criterios del usuario
        const criteria = {
            ocasion: document.getElementById('ia-select-ocasion').value,
            lluvia: document.getElementById('ia-toggle-lluvia').checked,
            temperatura: parseInt(document.getElementById('ia-range-temperatura').value)
        };

        // Filtro 1: Prendas Limpias y que no estén en la blacklist
        const disponibles = AppState.items.filter(i => i.estado === 'Limpio' && !AppState.blacklist.includes(i.id));
        
        // Filtro 2: Filtrar ligeramente por ocasión (permitir cierta flexibilidad para no quedarnos sin ropa)
        let pool = disponibles.filter(i => i.estilo === criteria.ocasion || i.formalidad >= 2);

        // Si el usuario no tiene ropa suficiente de ese estilo, usamos todas las limpias.
        if (pool.length < 3) pool = disponibles; 

        // Helper para extraer ropa aleatoria de una categoría
        const findGarment = (categorias) => {
            const matches = pool.filter(i => categorias.includes(i.categoria));
            return matches.length > 0 ? matches[Math.floor(Math.random() * matches.length)] : null;
        };

        const outfit = {
            top: findGarment(['Superior']),
            bottom: findGarment(['Inferior']),
            shoes: findGarment(['Calzado']),
            outer: criteria.temperatura < 18 ? findGarment(['Abrigo']) : null
        };

        setTimeout(() => {
            if (outfit.top && outfit.bottom && outfit.shoes) {
                this.renderOutfit(resDiv, outfit, criteria);
                document.getElementById('ml-feedback').classList.remove('hidden');
                
                // Guardar IDs para posible Blacklist
                AppState.lastOutfit = [outfit.top.id, outfit.bottom.id, outfit.shoes.id];
                if (outfit.outer) AppState.lastOutfit.push(outfit.outer.id);
            } else {
                resDiv.innerHTML = "<p class='error-msg'>No tienes suficientes prendas limpias de las categorías básicas (Superior, Inferior y Calzado) para armar este look.</p>";
                document.getElementById('ml-feedback').classList.add('hidden');
            }
        }, 800); // Pequeño delay para simular procesamiento "AI"
    },

    renderOutfit(container, o, criteria) {
        let html = `<div class="outfit-card">`;
        
        if (o.outer) {
            html += `<div class="outfit-part" style="border-color: ${o.outer.color}"><strong>Abrigo:</strong> ${o.outer.nombre}</div>`;
        }
        
        html += `
            <div class="outfit-part" style="border-color: ${o.top.color}"><strong>Superior:</strong> ${o.top.nombre}</div>
            <div class="outfit-part" style="border-color: ${o.bottom.color}"><strong>Inferior:</strong> ${o.bottom.nombre}</div>
            <div class="outfit-part" style="border-color: ${o.shoes.color}"><strong>Calzado:</strong> ${o.shoes.nombre}</div>
        </div>`;

        if (criteria.lluvia) {
            html += `<p style="margin-top:10px; font-size:0.8rem; color:var(--text-mid);">🌧️ <em>Consejo de Stylist: No olvides llevar paraguas o asegurarte de que tu calzado sea resistente al agua.</em></p>`;
        }

        container.innerHTML = html;
    },

    blacklistOutfit() {
        if (!AppState.lastOutfit) return;
        // Añadir a la lista negra temporal en memoria
        AppState.blacklist.push(...AppState.lastOutfit);
        alert("¡Anotado! He bloqueado esta combinación. Generando una nueva...");
        this.generate();
    }
};

// --- 6. EVENTOS GLOBALES (DELEGACIÓN) Y AUTH ---
document.addEventListener('click', async (e) => {
    // Buscar si el clic proviene de un botón (incluso si se hace clic en un span interno)
    const btn = e.target.closest('button');
    if (!btn) return;

    const id = btn.id;
    const dataId = btn.dataset.id;

    // Controladores de IDs únicos
    switch(id) {
        case 'btn-login':
            signInWithPopup(auth, provider).catch(err => console.error("Login falló:", err));
            break;
        case 'btn-logout':
            signOut(auth);
            break;
        case 'btn-toggle-theme':
            themeManager.toggle();
            break;
        case 'btn-subir':
            dataManager.saveItem();
            break;
        case 'btn-generar-outfit':
            stylistAI.generate();
            break;
        case 'btn-blacklist':
            stylistAI.blacklistOutfit();
            break;
        case 'btn-like-outfit':
            alert("¡Genial! Tu estilista ha aprendido de tus gustos.");
            document.getElementById('ml-feedback').classList.add('hidden');
            break;
        case 'btn-enviar-review':
            // Función placeholder para la comunidad
            const text = document.getElementById('review-text').value;
            if(text) {
                alert("¡Reseña publicada en la comunidad!");
                document.getElementById('review-text').value = '';
            }
            break;
    }

    // Controladores dinámicos (Tarjetas del grid)
    if (dataId) {
        if (btn.classList.contains('btn-state')) {
            dataManager.updateStatus(dataId, btn.dataset.status);
        }
        if (btn.classList.contains('btn-del')) {
            dataManager.deleteItem(dataId);
        }
        if (btn.classList.contains('btn-fav')) {
            const isFav = btn.dataset.fav === 'true';
            dataManager.toggleFav(dataId, isFav);
        }
    }
});

// Listener del Estado de Autenticación
onAuthStateChanged(auth, (user) => {
    const loginSection = document.getElementById('login-section');
    const mainSection = document.getElementById('user-section');

    if (user) {
        AppState.user = user;
        loginSection.classList.add('hidden');
        mainSection.classList.remove('hidden');
        
        // Actualizar UI del Header
        const nameDisplay = document.getElementById('user-name-display');
        const photoDisplay = document.getElementById('user-photo');
        
        if (nameDisplay) nameDisplay.innerText = user.displayName;
        if (photoDisplay && user.photoURL) {
            photoDisplay.innerHTML = `<img src="${user.photoURL}" style="width:100%; height:100%; object-fit:cover; border-radius:50%">`;
        }
        
        // Cargar datos por defecto
        dataManager.fetchCloset();
    } else {
        AppState.user = null;
        loginSection.classList.remove('hidden');
        mainSection.classList.add('hidden');
    }
});

// Arrancar Módulos Base
themeManager.init();
uiManager.init();