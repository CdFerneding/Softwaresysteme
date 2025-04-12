const drawarea = document.getElementById('draw-area');
    const info = document.getElementById('info');
    const list = document.getElementById('list');

    drawarea.addEventListener('mousemove', (event) => {
      const rect = drawarea.getBoundingClientRect();
      const x = Math.round(event.clientX - rect.left);
      const y = Math.round(event.clientY - rect.top);
      info.textContent = `Coordinates: x = ${x}, y = ${y}`;
    });

    drawarea.addEventListener('click', (event) => {
      const rect = drawarea.getBoundingClientRect();
      const x = Math.round(event.clientX - rect.left);
      const y = Math.round(event.clientY - rect.top);
      const li = document.createElement('li');
      li.textContent = `Punkt bei (x = ${x}, y = ${y})`;
      list.appendChild(li);
    });