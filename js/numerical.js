/**
 * js/numerical.js
 * Módulo de Análisis Numérico para el cálculo dinámico del umbral (T)
 * en el juego Just One.
 */

// ============================================================================
// 1. SIMILITUD DEL COSENO (Cálculo de Distancia Vectorial)
// ============================================================================
/**
 * Calcula la similitud del coseno entre dos vectores numéricos (Embeddings).
 * Retorna un valor entre 0.0 (ortogonales/diferentes) y 1.0 (idénticos).
 */
function cosineSimilarity(vecA, vecB) {
    if (!Array.isArray(vecA) || !Array.isArray(vecB)) {
        console.warn('cosineSimilarity: vector inválido', { vecA, vecB });
        return 0;
    }
    if (vecA.length !== vecB.length) {
        console.warn('cosineSimilarity: longitudes distintas', { lenA: vecA.length, lenB: vecB.length });
        return 0;
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < vecA.length; i++) {
        dotProduct += vecA[i] * vecB[i];
        normA += vecA[i] * vecA[i];
        normB += vecB[i] * vecB[i];
    }

    if (normA === 0 || normB === 0) return 0;

    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

// ============================================================================
// 2. MÉTODO DE BISECCIÓN (Calibración Rondas 1 a 3)
// ============================================================================
/**
 * Ejecuta UNA iteración del método de bisección basado en el error de la ronda.
 * El objetivo es encontrar la raíz de la función de error E(T) = actualRate - targetRate.
 * * @param {number} a - Límite inferior del intervalo actual.
 * @param {number} b - Límite superior del intervalo actual.
 * @param {number} currentT - El umbral T utilizado en la ronda que acaba de terminar.
 * @param {number} actualRate - Porcentaje de palabras que se eliminaron realmente (ej. 0.60).
 * @param {number} targetRate - Porcentaje ideal de eliminación (ej. 0.30).
 * @returns {object} Un objeto con el nuevo intervalo y el T calculado para la siguiente ronda.
 */
function nextT_Bisection(a, b, currentT, actualRate, targetRate) {
    const error = actualRate - targetRate;
    let newA = a;
    let newB = b;

    // Evaluamos el signo de la función de error
    if (error > 0) {
        // Se eliminaron demasiadas pistas (T fue muy bajo/estricto).
        // La raíz (el T ideal) debe ser un número mayor. Movemos el límite inferior.
        newA = currentT;
    } else if (error < 0) {
        // Se eliminaron muy pocas pistas (T fue muy alto/permisivo).
        // La raíz (el T ideal) debe ser un número menor. Movemos el límite superior.
        newB = currentT;
    }

    // El nuevo T es el punto medio del nuevo intervalo
    const nextT = (newA + newB) / 2;

    return { 
        nextT: nextT, 
        newA: newA, 
        newB: newB,
        error: error
    };
}

// ============================================================================
// 3. REGRESIÓN LINEAL POR MÍNIMOS CUADRADOS (Predicción Ronda 4+)
// ============================================================================
/**
 * Ajusta una recta y = mx + b a los datos históricos para predecir el siguiente T.
 * * @param {Array} historyX - Arreglo con los números de ronda [1, 2, 3, 4...].
 * @param {Array} historyY - Arreglo con los umbrales T utilizados en esas rondas.
 * @param {number} nextX - El número de la ronda que se va a jugar (para la cual predecimos).
 * @returns {number} El valor T predicho para la siguiente ronda.
 */
function leastSquaresPrediction(historyX, historyY, nextX) {
    const n = historyX.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;

    // Calcular las sumatorias necesarias para el sistema de ecuaciones
    for (let i = 0; i < n; i++) {
        sumX += historyX[i];
        sumY += historyY[i];
        sumXY += historyX[i] * historyY[i];
        sumXX += historyX[i] * historyX[i];
    }

    const denominator = (n * sumXX) - (sumX * sumX);

    // Evitar división por cero en caso de que X no varíe (no debería pasar en este juego)
    if (denominator === 0) return historyY[historyY.length - 1];

    // Cálculo de la pendiente (m) y el intercepto (b)
    const m = ((n * sumXY) - (sumX * sumY)) / denominator;
    const b = (sumY - (m * sumX)) / n;

    // Predecir el valor (y = mx + b)
    let predictionT = (m * nextX) + b;

    // Restricción del dominio: T es un porcentaje de similitud, no puede salir de [0, 1]
    if (predictionT > 1.0) predictionT = 1.0;
    if (predictionT < 0.0) predictionT = 0.0;

    return predictionT;
}