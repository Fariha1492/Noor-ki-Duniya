(async function () {
  'use strict';
  try {
    const r = await fetch('art/manifest.json');
    if (r.ok) window.ComicArt.useImages(await r.json(), 'art/');
  } catch (_e) { /* drawn art is used */ }
  const { scenes, kinds, moods, props, colorNames } = window.VOCAB;

  function figure(svg, caption) {
    const f = document.createElement('figure');
    f.innerHTML = svg; // trusted: generated locally by scenes.js, never from user input
    const c = document.createElement('figcaption');
    c.textContent = caption;
    f.appendChild(c);
    return f;
  }

  const sceneBox = document.getElementById('scenes');
  scenes.forEach((name) => sceneBox.appendChild(figure(window.ComicArt.renderSceneOnly(name), name)));

  const peopleBox = document.getElementById('people');
  kinds.forEach((kind) => {
    moods.forEach((mood) => {
      peopleBox.appendChild(figure(window.ComicArt.renderCharacter(kind, mood, kind + ' ' + mood), kind + ' / ' + mood));
    });
  });

  const propBox = document.getElementById('props');
  props.forEach((name) => propBox.appendChild(figure(window.ComicArt.drawProp(name), name)));
})();
