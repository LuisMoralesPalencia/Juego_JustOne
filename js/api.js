/**
 * js/api.js
 * Módulo de comunicación con la API de Google Gemini para obtener Embeddings.
 */

/**
 * Obtiene el vector de representación (embedding) de una sola palabra.
 * @param {string} word - La palabra a procesar.
 * @param {string} apiKey - Tu clave de API de Google Cloud.
 * @returns {Array<number>|null} - El vector numérico o null si hay error.
 */
async function getEmbedding(word, apiKey) {
    // Usamos el modelo text-embedding-004, ideal para capturar semántica
    const url = `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${apiKey}`;

    const requestBody = {
        model: "models/text-embedding-004",
        content: {
            parts: [{ text: word }]
        }
    };

    try {
        const response = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(requestBody)
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(`Error HTTP ${response.status}: ${errorData.error?.message || 'Desconocido'}`);
        }

        const data = await response.json();
        // Retornamos el array de números de coma flotante que conforma el vector
        return data.embedding.values; 

    } catch (error) {
        console.error(`Error al obtener embedding para "${word}":`, error);
        return null;
    }
}

/**
 * Recibe un arreglo de palabras y obtiene todos sus embeddings en paralelo.
 * @param {Array<string>} wordsArray - Lista de palabras del turno actual.
 * @param {string} apiKey - Tu clave de API.
 * @returns {Array<Array<number>>} - Un arreglo que contiene los vectores de cada palabra.
 */
async function getAllEmbeddings(wordsArray, apiKey) {
    // Al usar map y Promise.all, las peticiones de red salen al mismo tiempo
    const promises = wordsArray.map(word => getEmbedding(word, apiKey));
    
    // Esperamos a que todas las promesas se resuelvan
    const embeddings = await Promise.all(promises);
    return embeddings;
}