/**
 * js/main.js
 * Orquestador principal del juego Just One.
 * Une la UI, la API de Google y los Métodos Numéricos.
 */

// --- ESTADO GLOBAL DEL JUEGO ---
let gameState = {
    round: 1,
    currentT: 0.75, // Umbral inicial (75% de similitud)
    intervalA: 0.5, // Límite inferior para Bisección
    intervalB: 1.0, // Límite superior para Bisección
    targetRate: 0.25, // Queremos que, idealmente, se elimine el 25% de las pistas
    historyX: [], // Rondas para Mínimos Cuadrados
    historyY: []  // Valores de T para Mínimos Cuadrados
};

// --- REFERENCIAS A ELEMENTOS DE LA UI ---
const btnProcess = document.getElementById('btn-process');
const wordsInput = document.getElementById('words-input');
const apiKeyInput = document.getElementById('api-key');
const resultsList = document.getElementById('results-list');
const displayT = document.getElementById('display-t');
const displayRound = document.getElementById('display-round');

// --- LÓGICA PRINCIPAL ---

btnProcess.addEventListener('click', async () => {
    const apiKey = apiKeyInput.value.trim();
    const rawInput = wordsInput.value.trim();

    if (!apiKey) return alert("Por favor, ingresa tu API Key de Google Cloud.");
    if (!rawInput) return alert("Ingresa algunas pistas para jugar.");

    // 1. Pre-procesamiento: Limpiar palabras y quitar espacios
    const words = rawInput.split(',').map(w => w.trim().toLowerCase()).filter(w => w !== "");
    
    btnProcess.disabled = true;
    btnProcess.innerText = "Calculando con IA...";

    try {
        // 2. Obtener los Embeddings (Vectores) de la API
        const embeddings = await getAllEmbeddings(words, apiKey);
        
        if (!embeddings || embeddings.some(e => e === null)) {
            throw new Error("No se pudieron obtener todos los vectores de la IA.");
        }

        // 3. Comparar Similitud y decidir eliminaciones
        // Usamos un Set para marcar los índices de palabras que deben morir
        let indicesAEliminar = new Set();
        let missingEmbeddings = new Set();

        for (let i = 0; i < words.length; i++) {
            for (let j = i + 1; j < words.length; j++) {
                const vecA = embeddings[i];
                const vecB = embeddings[j];

                if (!Array.isArray(vecA) || !Array.isArray(vecB)) {
                    missingEmbeddings.add(i);
                    missingEmbeddings.add(j);
                    console.warn('Falta embedding para par:', { i, j, wordA: words[i], wordB: words[j], vecA, vecB });
                    continue;
                }

                if (vecA.length !== vecB.length) {
                    console.warn('Dimensión distinta entre vectores:', { i, j, lenA: vecA.length, lenB: vecB.length });
                    continue;
                }

                const sim = cosineSimilarity(vecA, vecB);
                console.log(`Similitud entre "${words[i]}" y "${words[j]}": ${sim.toFixed(4)}`);

                if (sim > gameState.currentT) {
                    indicesAEliminar.add(i);
                    indicesAEliminar.add(j);
                }
            }
        }

        if (missingEmbeddings.size > 0) {
            alert('Error: faltan embeddings para algunas palabras. Revisa la consola para más detalles.');
        }

        // 4. Mostrar resultados en la pantalla
        renderResults(words, indicesAEliminar);

        // 5. ACTUALIZACIÓN DEL MODELO NUMÉRICO
        updateDifficulty(words.length, indicesAEliminar.size);

    } catch (error) {
        alert("Error: " + error.message);
    } finally {
        btnProcess.disabled = false;
        btnProcess.innerText = "Procesar y Eliminar";
    }
});

/**
 * Muestra en el HTML qué palabras fueron eliminadas y cuáles no.
 */
function renderResults(words, eliminatedSet) {
    resultsList.innerHTML = "";
    words.forEach((word, index) => {
        const li = document.createElement('li');
        if (eliminatedSet.has(index)) {
            li.innerHTML = `<strike style="color: red;">${word}</strike> (Eliminada)`;
        } else {
            li.innerHTML = `<b style="color: green;">${word}</b> (Válida)`;
        }
        resultsList.appendChild(li);
    });
}

/**
 * El núcleo de tu proyecto: Aplica Bisección o Mínimos Cuadrados
 */
function updateDifficulty(totalWords, eliminatedCount) {
    const actualRate = eliminatedCount / totalWords;
    
    // Guardamos en el historial para Mínimos Cuadrados
    gameState.historyX.push(gameState.round);
    gameState.historyY.push(gameState.currentT);

    console.log(`--- Fin de Ronda ${gameState.round} ---`);
    console.log(`T usado: ${gameState.currentT.toFixed(4)} | Eliminación: ${actualRate * 100}%`);

    if (gameState.round <= 3) {
        // --- MÉTODO DE BISECCIÓN ---
        const result = nextT_Bisection(
            gameState.intervalA, 
            gameState.intervalB, 
            gameState.currentT, 
            actualRate, 
            gameState.targetRate
        );
        
        gameState.currentT = result.nextT;
        gameState.intervalA = result.newA;
        gameState.intervalB = result.newB;
        console.log("Ajuste por Bisección aplicado.");
    } else {
        // --- MÉTODO DE MÍNIMOS CUADRADOS ---
        const prediction = leastSquaresPrediction(
            gameState.historyX, 
            gameState.historyY, 
            gameState.round + 1
        );
        
        gameState.currentT = prediction;
        console.log("Predicción por Mínimos Cuadrados aplicada.");
    }

    // Actualizar UI del estado
    gameState.round++;
    displayT.innerText = gameState.currentT.toFixed(4);
    displayRound.innerText = gameState.round;
}