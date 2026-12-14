/*
 * Shared vocabulary: the only scenes, characters, moods and props the AI is
 * allowed to ask for. The server validates against it, the tool schema sent to
 * Claude is built from it, and the browser draws from it. One source of truth.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VOCAB = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const colors = {
    red: '#e8554e',
    blue: '#3d7fd9',
    green: '#3aa876',
    yellow: '#f2b830',
    purple: '#8e63c9',
    orange: '#f28a30',
    pink: '#ee7aa6',
    teal: '#1f9fa6',
  };

  return {
    scenes: [
      'classroom', 'park', 'home', 'kitchen', 'market', 'school_ground',
      'garden', 'street', 'farm', 'library', 'river',
    ],
    kinds: ['boy', 'girl', 'teacher', 'mother', 'father', 'noor'],
    moods: ['neutral', 'happy', 'surprised', 'thinking', 'sad'],
    colors,
    colorNames: Object.keys(colors),
    props: [
      'book', 'ball', 'apple', 'mango', 'banana', 'tree', 'cat', 'dog',
      'bird', 'flower', 'pencil', 'bag', 'kite', 'cup', 'chair', 'table',
      'house', 'car', 'fish', 'clock', 'balloon', 'umbrella',
    ],
    limits: {
      minPanels: 4,
      maxPanels: 6,
      maxCastPerPanel: 3,
      maxCharacters: 4,
      maxPropsPerPanel: 3,
      maxDialoguePerPanel: 2,
      maxQuiz: 4,
      title: 60,
      explanation: 220,
      dialogue: 90,
      caption: 100,
      keyPoint: 90,
      maxKeyPoints: 4,
      question: 110,
      option: 40,
      quizExplanation: 140,
      name: 20,
    },
  };
});
