import { usePreferences } from "@wwa/ui";
import { useEffect, useRef } from "react";

/**
 * Palco da tela de entrada: fumaça violeta num shader WebGL (ruído fBm com dupla deformação de domínio), com brilhos rosa e pêssego só
 * dentro dela, como os campos com grão do design system. O ponteiro mexe a fumaça. No Papel vira tinta violeta sobre papel creme. Desenha
 * pequeno e o navegador amplia (é tudo gradiente suave), até 30 quadros por segundo, e para quando sai da tela. Com
 * `prefers-reduced-motion` desenha um quadro só; sem WebGL fica o fundo em CSS por trás.
 */
const SCALE = 0.4;

const VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";

const FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uPointer;
uniform float uPaper;

float hash(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 19.19); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  float a = hash(i), b = hash(i + vec2(1., 0.)), c = hash(i + vec2(0., 1.)), d = hash(i + vec2(1., 1.));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0., amp = .5;
  mat2 turn = mat2(.8, -.6, .6, .8);
  for (int i = 0; i < 5; i++) { v += amp * noise(p); p = turn * p * 2.03 + vec2(3.1, 7.7); amp *= .5; }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;
  float aspect = uRes.x / uRes.y;
  vec2 p = vec2(uv.x * aspect, uv.y) * 1.4;
  float t = uTime * .06;

  // O ponteiro abre um redemoinho lento.
  vec2 d = p - vec2(uPointer.x * aspect, uPointer.y) * 1.4;
  p += vec2(-d.y, d.x) * exp(-dot(d, d) * 1.8) * .5;

  // Dupla deformação de domínio: plumas que se enrolam.
  vec2 q = vec2(fbm(p + vec2(0., t)), fbm(p + vec2(4.7, 1.9) - t * .7));
  vec2 r = vec2(fbm(p + 3.2 * q + vec2(1.3, 8.4) + t), fbm(p + 3.2 * q + vec2(6.1, 2.3) - t * .9));
  float f = fbm(p + 2.4 * r + vec2(t * .3, -t * .2));

  float smoke = smoothstep(.28, .86, f);
  float rim = smoothstep(.56, .72, f) * (1. - smoothstep(.72, .92, f));
  float warm = smoothstep(.45, .8, r.x) * rim;

  // Roxo: fundo violeta-preto, fumaça do índigo ao lilás, brilho rosa e pêssego só nas bordas das plumas.
  vec3 night = mix(vec3(.027, .024, .047), vec3(.055, .043, .094), uv.y);
  vec3 dark = night;
  dark = mix(dark, vec3(.165, .047, .561), smoke * .85);
  dark = mix(dark, vec3(.357, .169, .851), smoothstep(.55, .95, f) * .75);
  dark += vec3(.612, .482, 1.) * rim * .35;
  dark = mix(dark, vec3(1., .561, .722), warm * .35);
  dark = mix(dark, vec3(1., .698, .478), warm * smoothstep(.6, .9, q.y) * .3);

  // Papel: tinta violeta sobre papel creme.
  vec3 paper = vec3(.957, .945, .918);
  vec3 light = mix(paper, vec3(.357, .169, .851), smoke * .55);
  light = mix(light, vec3(.165, .047, .561), smoothstep(.62, .95, f) * .55);
  light = mix(light, vec3(1., .561, .722), warm * .18);

  vec3 color = mix(dark, light, uPaper);
  // Grão de filme (o design system pede grão em todo campo de cor).
  color += (hash(gl_FragCoord.xy + fract(uTime)) - .5) * .045;
  gl_FragColor = vec4(color, 1.);
}`;

export function SmokeStage() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { theme } = usePreferences();
  const paperTarget = useRef(theme === "light" ? 1 : 0);
  const redraw = useRef<() => void>(() => {});

  useEffect(() => {
    paperTarget.current = theme === "light" ? 1 : 0;
    redraw.current();
  }, [theme]);

  useEffect(() => {
    const el = canvas.current;
    const gl = el?.getContext("webgl", { antialias: false, alpha: false, depth: false, preserveDrawingBuffer: false });
    if (el == null || gl == null) return;
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (shader == null) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };
    const program = gl.createProgram();
    const vs = compile(gl.VERTEX_SHADER, VERTEX);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    if (program == null || vs == null || fs == null) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    // biome-ignore lint/correctness/useHookAtTopLevel: useProgram é do WebGL, não um hook do React
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(program, "uRes");
    const uTime = gl.getUniformLocation(program, "uTime");
    const uPointer = gl.getUniformLocation(program, "uPointer");
    const uPaper = gl.getUniformLocation(program, "uPaper");

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const pointer = { x: 0.65, y: 0.45, tx: 0.65, ty: 0.45 };
    const started = performance.now();
    let paper = paperTarget.current;
    let time = 30;
    let frame = 0;
    let last = 0;
    let visible = true;

    const draw = () => {
      gl.uniform2f(uRes, el.width, el.height);
      gl.uniform1f(uTime, time);
      gl.uniform2f(uPointer, pointer.x, pointer.y);
      gl.uniform1f(uPaper, paper);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (!visible || now - last < 1000 / 30 - 2) return;
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      time = 30 + (now - started) / 1000;
      pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 2);
      pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 2);
      paper += (paperTarget.current - paper) * Math.min(1, dt * 3.5);
      draw();
    };
    const start = () => {
      cancelAnimationFrame(frame);
      if (reduced.matches) draw();
      else frame = requestAnimationFrame(tick);
    };
    redraw.current = () => {
      if (!reduced.matches) return;
      paper = paperTarget.current;
      draw();
    };
    const onMove = (event: PointerEvent) => {
      const box = el.getBoundingClientRect();
      pointer.tx = (event.clientX - box.left) / box.width;
      pointer.ty = 1 - (event.clientY - box.top) / box.height;
    };
    const resize = new ResizeObserver(() => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2) * SCALE;
      el.width = Math.max(1, Math.round(el.clientWidth * ratio));
      el.height = Math.max(1, Math.round(el.clientHeight * ratio));
      gl.viewport(0, 0, el.width, el.height);
      draw();
    });
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
    });
    resize.observe(el);
    seen.observe(el);
    el.addEventListener("pointermove", onMove);
    reduced.addEventListener("change", start);
    start();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      seen.disconnect();
      el.removeEventListener("pointermove", onMove);
      reduced.removeEventListener("change", start);
    };
  }, []);

  return (
    <div aria-hidden="true" className="absolute inset-0">
      <canvas ref={canvas} className="h-full w-full" data-testid="smoke-stage" />
    </div>
  );
}
