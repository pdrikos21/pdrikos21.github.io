// The moving background: folds of cobalt silk, drawn by the graphics card (WebGL).
// The light follows the pointer; on phones it wanders by itself.
// If WebGL is not available, the plain gradient of style.css stays.

const VERTEX = `
attribute vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }
`;

const FRAGMENT = `
precision highp float;
uniform vec2 size;
uniform vec2 light;
uniform float time;

// Height of the cloth at a point: waves that bend other waves.
float cloth(vec2 p) {
  float t = time * 0.11;
  p += 0.55 * vec2(sin(p.y * 1.3 + t), cos(p.x * 1.1 - t * 0.8));
  p += 0.32 * vec2(sin(p.y * 2.7 - t * 1.3 + 1.7), cos(p.x * 2.3 + t));
  p += 0.14 * vec2(sin(p.y * 5.1 + t * 1.7), cos(p.x * 4.3 - t * 1.5 + 0.6));
  return 0.5 * sin(p.x * 1.9 + p.y * 1.4) + 0.22 * sin(p.x * 3.7 - p.y * 2.2 + t * 2.0);
}

void main() {
  vec2 uv = gl_FragCoord.xy / size;
  // Same size of folds on phones and wide screens.
  vec2 p = (gl_FragCoord.xy - 0.5 * size) / (0.45 * (size.x + size.y)) * 3.1;
  p = mat2(0.82, -0.57, 0.57, 0.82) * p;

  // The slope of the cloth tells where it faces.
  float e = 0.012;
  float h = cloth(p);
  vec3 normal = normalize(vec3(h - cloth(p + vec2(e, 0.0)), h - cloth(p + vec2(0.0, e)), e * 0.8));

  vec3 toLight = normalize(vec3((light - uv) * vec2(1.6, 1.3), 0.55));
  float diffuse = max(dot(normal, toLight), 0.0);
  float shine = pow(max(dot(reflect(-toLight, normal), vec3(0.0, 0.0, 1.0)), 0.0), 9.0);
  // A second, warm light from the opposite side.
  vec3 toWarm = normalize(vec3(-0.75, -0.35, 0.42));
  float warm = pow(max(dot(reflect(-toWarm, normal), vec3(0.0, 0.0, 1.0)), 0.0), 14.0);

  vec3 color = mix(vec3(0.012, 0.026, 0.13), vec3(0.02, 0.17, 0.95), diffuse * diffuse);
  color += vec3(0.4, 0.68, 1.0) * shine * 0.7;
  // Orange glints, in the colour of the wall in the portrait.
  color = mix(color, vec3(1.0, 0.56, 0.36), warm * 0.85);

  // Calmer towards the bottom left, where the name is.
  color *= mix(0.42, 1.0, smoothstep(0.0, 1.0, length((uv - vec2(0.0, 0.05)) * vec2(0.8, 1.0))));
  // Fine grain hides colour steps.
  color += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.018;
  gl_FragColor = vec4(color, 1.0);
}
`;

export function startBackground() {
  const canvas = document.createElement('canvas');
  canvas.className = 'silk';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl', { antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) return;

  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);

  // One triangle that covers the whole screen.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'position');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
  const uniform = (name) => gl.getUniformLocation(program, name);
  const [sizeAt, lightAt, timeAt] = ['size', 'light', 'time'].map(uniform);

  document.body.prepend(canvas);

  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const light = { x: 0.72, y: 0.8 };
  let pointer = null;
  let frame = 0;

  const draw = (now) => {
    const seconds = still.matches ? 0 : now / 1000;
    // Without a mouse, the light moves slowly on its own.
    const target = pointer ?? {
      x: 0.6 + 0.35 * Math.sin(seconds * 0.23),
      y: 0.7 + 0.25 * Math.cos(seconds * 0.17),
    };
    light.x += (target.x - light.x) * 0.035;
    light.y += (target.y - light.y) * 0.035;
    gl.uniform2f(sizeAt, canvas.width, canvas.height);
    gl.uniform2f(lightAt, light.x, light.y);
    gl.uniform1f(timeAt, 40 + seconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (now) => {
    draw(now);
    frame = requestAnimationFrame(loop);
  };
  // Runs only while someone is looking, and never with "reduce motion".
  const update = () => {
    cancelAnimationFrame(frame);
    if (document.hidden) return;
    if (still.matches) draw(0);
    else frame = requestAnimationFrame(loop);
  };
  const resize = () => {
    // The folds are soft, so fewer pixels look the same and save battery.
    const scale = Math.min(devicePixelRatio, 2) * 0.6;
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (still.matches) draw(0);
  };

  addEventListener('resize', resize);
  addEventListener('pointermove', (event) => {
    if (event.pointerType === 'mouse') pointer = { x: event.clientX / innerWidth, y: 1 - event.clientY / innerHeight };
  });
  document.documentElement.addEventListener('pointerleave', () => { pointer = null; });
  document.addEventListener('visibilitychange', update);
  still.addEventListener('change', update);
  resize();
  update();
}
