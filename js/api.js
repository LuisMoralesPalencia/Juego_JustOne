/**
 * js/api.js
 * Módulo de comunicación con la API de Google Gemini para obtener Embeddings.
 *
 * Nota: Asegúrate de usar el `modelId` exacto que devuelve ListModels. Por
 * defecto usamos 'gemini-embedding-001' (sin prefijo 'models/'). Si tu
 * ListModels devuelve otro id, reemplázalo en la variable `modelId`.
 */

// Clave para persistir la configuración de embedding que funcione
const EMBED_CONFIG_KEY = 'embedConfig';
let cachedEmbedConfig = null;
try {
    const stored = localStorage.getItem(EMBED_CONFIG_KEY);
    if (stored) cachedEmbedConfig = JSON.parse(stored);
} catch (e) {
    console.warn('No se pudo leer embedConfig de localStorage', e);
}

/**
 * Realiza una llamada batch a la API de embeddings y devuelve un arreglo
 * de vectores (o null en la posición correspondiente si hay error).
 * @param {Array<string>} wordsArray
 * @param {string} apiKey
 * @returns {Array<Array<number>|null>}
 */
async function tryEmbedRequest(modelId, apiKey, wordsArray, apiVersion = 'v1', mode = 'contents') {
    // mode: 'contents' -> { contents: [...] } (batch)
    // mode: 'content_parts' -> { content: { parts: [{text:...}, ...] } } (alternative)
    // Normalizar modelId para aceptar tanto 'models/...' como 'gemini-...'
    const normalizedModelId = (typeof modelId === 'string' && modelId.startsWith('models/')) ? modelId.split('/').pop() : modelId;
    const url = `https://generativelanguage.googleapis.com/${apiVersion}/models/${normalizedModelId}:embedContent?key=${apiKey}`;
    let body;
    if (mode === 'contents') {
        body = { contents: wordsArray, config: { taskType: 'SEMANTIC_SIMILARITY' } };
    } else {
        body = { content: { parts: wordsArray.map(w => ({ text: w })) } };
    }

    const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });

    const text = await resp.text();
    let data;
    try { data = JSON.parse(text); } catch (e) { data = text; }

    if (!resp.ok) {
        // Loguear como warning porque durante la detección es normal probar varios modelos
        console.warn('tryEmbedRequest fallo', { apiVersion, mode, status: resp.status, body: data });
        throw { status: resp.status, body: data, apiVersion, mode };
    }

    // Normalizar respuesta a un array de vectores
    const normalizeEntry = (entry) => {
        if (!entry) return null;
        if (Array.isArray(entry)) return entry;
        if (Array.isArray(entry.values)) return entry.values;
        if (entry.embedding && Array.isArray(entry.embedding.values)) return entry.embedding.values;
        if (Array.isArray(entry.data)) return entry.data; // fallback
        return null;
    };

    if (Array.isArray(data.embeddings)) {
        const mapped = data.embeddings.map(normalizeEntry);
        // Asegurar longitud igual a wordsArray (pad con nulls si hiciera falta)
        return wordsArray.map((_, idx) => (mapped[idx] !== undefined ? mapped[idx] : null));
    }

    if (data.embedding && Array.isArray(data.embedding.values)) {
        const first = normalizeEntry(data.embedding);
        return wordsArray.map((_, idx) => idx === 0 ? first : null);
    }

    throw { status: resp.status, body: data, message: 'No se encontraron embeddings en la respuesta' };
}

// Generador determinista de embeddings de prueba (usado como fallback)
function generateMockEmbedding(word, dim = 16) {
    const seed = String(word || '').split('').reduce((s, c) => s + c.charCodeAt(0), 0) + 7;
    return Array.from({ length: dim }, (_, i) => ((seed + (i + 1) * 997) % 100) / 100);
}

async function getAllEmbeddings(wordsArray, apiKey) {
    if (!Array.isArray(wordsArray) || wordsArray.length === 0) return [];
    if (!apiKey) {
        console.error('getAllEmbeddings: API key faltante');
        return wordsArray.map(() => null);
    }

    // Si ya detectamos una configuración válida previamente, úsala directamente
    if (cachedEmbedConfig) {
        try {
            const { modelId, apiVersion, mode } = cachedEmbedConfig;
            let result = await tryEmbedRequest(modelId, apiKey, wordsArray, apiVersion, mode);
            // Rellenar con mocks si hay entradas ausentes
            const missing = result.map((v, i) => ({ v, i })).filter(x => !Array.isArray(x.v)).map(x => x.i);
            if (missing.length > 0) {
                console.warn('getAllEmbeddings: usando configuración cacheada pero faltaron embeddings; rellenando con mocks', { missing });
                result = result.map((v, i) => Array.isArray(v) ? v : generateMockEmbedding(wordsArray[i]));
            }
            console.info('getAllEmbeddings: usando configuración cacheada', cachedEmbedConfig);
            return result;
        } catch (err) {
            console.warn('getAllEmbeddings: configuración cacheada falló; limpiando cache y reintentando', cachedEmbedConfig, err);
            try { localStorage.removeItem(EMBED_CONFIG_KEY); } catch (e) {}
            cachedEmbedConfig = null;
            // continuar para detectar de nuevo
        }
    }

    const modelCandidates = ['gemini-embedding-001', 'embedding-001', 'text-embedding-004'];
    const apiVersions = ['v1', 'v1beta'];
    const modes = ['contents', 'content_parts'];

    for (const modelId of modelCandidates) {
        for (const apiVersion of apiVersions) {
            for (const mode of modes) {
                try {
                    let result = await tryEmbedRequest(modelId, apiKey, wordsArray, apiVersion, mode);
                    console.info('getAllEmbeddings: éxito con', { modelId, apiVersion, mode });
                    // Rellenar con mocks si algunas entradas faltaron
                    const missingIndices = result.map((v, i) => ({ v, i })).filter(x => !Array.isArray(x.v)).map(x => x.i);
                    if (missingIndices.length > 0) {
                        console.warn('getAllEmbeddings: se rellenarán embeddings faltantes con mocks', { missingIndices });
                        result = result.map((v, i) => Array.isArray(v) ? v : generateMockEmbedding(wordsArray[i]));
                    }
                    // Guardar configuración válida para futuros llamados (reduce errores en consola)
                    cachedEmbedConfig = { modelId, apiVersion, mode };
                    try { localStorage.setItem(EMBED_CONFIG_KEY, JSON.stringify(cachedEmbedConfig)); } catch (e) { console.warn('No se pudo guardar embedConfig', e); }
                    return result;
                } catch (err) {
                    // Continuar probando otras variantes; registrar último error
                    console.warn('getAllEmbeddings intento fallido', { modelId, apiVersion, mode, err });
                }
            }
        }
    }

    // Si todos los intentos fallaron, usar mocks deterministas para permitir pruebas locales
    console.warn('getAllEmbeddings: todos los intentos fallaron. Usando embeddings mock para continuar con la UI (revisa Network/Response para diagnosticar).');
    return wordsArray.map((w) => generateMockEmbedding(w));
}

async function getEmbedding(word, apiKey) {
    const res = await getAllEmbeddings([word], apiKey);
    return res[0] || null;
}