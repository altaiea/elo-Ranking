/* ======================================================
   DUO NETWORK: THE SPHERES AND THE TUBES THEY JOIN THROUGH
   What makes the players look like real polished metal:

     studioLight(T, renderer)   the room they reflect: a dark photo studio with one large softbox and
                                four strip lights. It is drawn from the sums in ROOM, so there is no picture
                                to download. Only the spheres, rims and tubes use it: the lines keep the
                                softly lit room in js/duoNetwork3d.js.
     finish(T, material, ...)   wear for the rims and the tubes: fine brushing and smudges.
     blackBall(T, ...)          the spheres, in black chrome. Each one works out, pixel by pixel, how
                                the lines that meet it are reflected in its own surface.
     tubeShape(T)               the small turned tube where a line meets a sphere.
====================================================== */
const LIGHT = [0.50, 0.62, 0.60];              // where the big softbox is, seen from the globe

/* ---------- patterns ---------- */
// Repeatable "random" numbers and soft lumps. lumps gives one number, lumps3 three at once.
const PATTERNS = `
float h1(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float lumps(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 lumps3(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;

/* ---------- the room ---------- */
const ROOM = `
varying vec3 vDir;
// a softbox: a bright rectangle, a little brighter in its middle, with soft edges
float box(vec3 d, vec3 at, vec2 size, float edge) {
    vec3 c = normalize(at), r = normalize(cross(abs(c.y) > .95 ? vec3(0., 0., 1.) : vec3(0., 1., 0.), c)), u = cross(c, r);
    float t = dot(d, c); if (t < .02) return 0.;
    vec2 p = vec2(dot(d, r), dot(d, u)) / t / size, q = 1. - smoothstep(vec2(1. - edge), vec2(1. + edge), abs(p));
    return q.x * q.y * (1.15 - .45 * dot(p, p) * .5);
}
void main() {
    vec3 d = normalize(vDir), warm = vec3(1., .93, .82), cool = vec3(.80, .89, 1.);
    vec3 c = mix(vec3(.055, .048, .042), vec3(.20, .20, .215), smoothstep(-.5, 1., d.y));          // the dark room itself
    c += warm * .30 * smoothstep(-.15, -.9, d.y);                                                 // light coming back off the floor
    c += vec3(.16) * smoothstep(.2, 1., d.z);                                                     // a white card behind the camera
    vec3 key = vec3(${LIGHT.join(", ")});
    c += warm * 7.5 * box(d, key, vec2(.46, .36), .10);
    c += cool * 7.0 * box(d, vec3(-.94, .12, .42), vec2(.085, .95), .25);                          // tall strip, left
    c += cool * 9.0 * box(d, vec3(-.62, .10, -.78), vec2(.12, 1.1), .25);                          // two behind, for bright edges
    c += warm * 9.0 * box(d, vec3(.80, -.05, -.60), vec2(.10, 1.1), .25);
    c += vec3(1.) * 4.5 * box(d, vec3(0., 1., -.12), vec2(.95, .16), .30);                         // one overhead
    c += warm * 1.3 * box(d, vec3(.35, -.75, .55), vec2(.60, .14), .50);                           // a dim one low down
    gl_FragColor = vec4(c, 1.);
}`;
export function studioLight(T, renderer, size = 256) {
    const room = new T.Scene(), walls = new T.Mesh(new T.SphereGeometry(10, 32, 16), new T.ShaderMaterial({
        side: T.BackSide, depthWrite: false, vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }", fragmentShader: ROOM }));
    room.add(walls);
    const maker = new T.PMREMGenerator(renderer), light = maker.fromScene(room, 0, 0.1, 100, { size }).texture;
    walls.geometry.dispose(); walls.material.dispose();
    return light;
}

/* ---------- slotting it into the drawing library's metal ---------- */
// The studio, seen in any direction. rough: 0 a mirror, 1 completely blurred.
const ROOM_AT = `
vec3 roomAt(vec3 way, float rough) { return textureLod(envMap, envMapRotation * transformDirectionByInverseViewMatrix(way, viewMatrix), roughnessToMip(rough)).rgb * envMapIntensity; }`;
// Things that are faded are not see-through: they stay solid and stand in the dark, as if their light were turned down.
const FADED = `outgoingLight *= opacity; diffuseColor.a = 1.;`;
const slot = (shader, head) => {
    shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\n" + PATTERNS + head)
        .replace("#include <lights_pars_begin>", ROOM_AT + "\n#include <lights_pars_begin>")
        .replace("#include <opaque_fragment>", FADED + "\n#include <opaque_fragment>");
};

// wear for the rims and the tubes. grain: which way the brushing runs, as a sum giving two numbers (across it, along it).
// dark: where less light gets in, as a sum from 0 to 1.
export function finish(material, { name, grain, instanced, dark = "1." }) {
    material.onBeforeCompile = shader => {
        slot(shader, "varying vec3 vOwn; varying vec3 vWhere;");
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vOwn; varying vec3 vWhere;")
            .replace("#include <begin_vertex>", `#include <begin_vertex>\nvOwn = position; vWhere = ${instanced ? "instanceMatrix[3].xyz * 40." : "modelMatrix[3].xyz * 0."};`);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        vec2 brush = ${grain}; float fine = 1. - smoothstep(.35, 1.1, fwidth(brush.x) * 1.);
        vec3 hair = lumps3(vec3(brush, vWhere.x + vWhere.y)) - .5; float smudge = lumps(vOwn * 2.3 + vWhere * 3.);
        roughnessFactor = clamp(roughnessFactor + .16 * (smudge - .45) + .10 * hair.x * fine, .06, 1.);`)
            .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\nnormal = normalize(normal + hair * .13 * fine);`)
            .replace("#include <lights_fragment_end>", `#include <lights_fragment_end>\nfloat crease = ${dark}; reflectedLight.indirectSpecular *= crease; reflectedLight.directSpecular *= crease;`);
    };
    material.customProgramCacheKey = () => "duo-finish-" + name;
    return material;
}

/* ---------- the players' spheres: black chrome ---------- */
export const RODS = 16;            // at most this many lines are reflected in one sphere (17 players: 16 partners)
export function blackBall(T, material, turn) {
    const uniforms = {
        uRods: { value: Array.from({ length: RODS }, () => new T.Vector4()) },        // each line: the way it leaves the sphere, and its thickness (the sphere is 1)
        uTints: { value: Array.from({ length: RODS }, () => new T.Color()) }, uCount: { value: 0 }, uTurn: turn, uOdd: { value: 0 }
    };
    material.onBeforeCompile = shader => {
        slot(shader, `
varying vec3 vOwn; uniform vec4 uRods[${RODS}]; uniform vec3 uTints[${RODS}]; uniform int uCount; uniform mat3 uTurn; uniform float uOdd;`);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vOwn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvOwn = position;");
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <lights_physical_fragment>", `
        vec3 own = normalize(vOwn);
        float smudge = lumps(own * 2.6 + uOdd), prints = lumps(own * vec3(9., 5., 9.) + uOdd * 2.);          // where hands have been
        float haze = smoothstep(.52, .85, smudge) * (.5 + .5 * prints);
        #include <lights_physical_fragment>
        material.clearcoatRoughness = clamp(.035 + .20 * haze + .02 * prints, .03, 1.);`)
            .replace("#include <lights_fragment_maps>", `#include <lights_fragment_maps>
        // follow the reflected ray and see whether it runs into one of the lines leaving this sphere
        vec3 away = reflect(-geometryViewDir, normal); vec3 ray = away * uTurn; float dark = 1.;             // away * uTurn: the ray as the globe sees it, unturned
        float nearest = 1e3, cover = 0.; vec3 seen = vec3(0.);
        for (int i = 0; i < ${RODS}; i++) {
            if (i >= uCount) break;
            vec3 e = uRods[i].xyz; float thick = uRods[i].w, up = dot(own, e);
            dark *= 1. - .85 * exp(-max(sqrt(max(2. - 2. * up, 0.)) - thick, 0.) * 9.) * step(0., up);       // the sphere is darker close to where a line joins
            vec3 p = own - e * up, q = ray - e * dot(ray, e);
            float a = dot(q, q), b = dot(p, q), c = dot(p, p) - thick * thick, d = b * b - a * c;
            if (d < 0. || a < 1e-5) continue;
            float t = (-b - sqrt(d)) / a, s = up + t * dot(ray, e);
            if (t < 0. || s < .6 || s > 14. || t > nearest) continue;
            nearest = t; cover = smoothstep(0., .45, d / (a * thick * thick)); vec3 n = uTurn * ((p + q * t) / thick);
            seen = uTints[i] * (roomAt(reflect(away, n), .3) + .05) * smoothstep(14., 5., s);
        }
        cover *= smoothstep(.42, .72, abs(normal.z));                                                        // seen edge-on they would only look ragged
        radiance = mix(radiance, seen, cover); clearcoatRadiance = mix(clearcoatRadiance, seen, cover);
        float rimmed = 1. - smoothstep(.0, .42, abs(normal.z)); dark *= 1. - .75 * rimmed;                    // the rim shades the edge it holds
        radiance *= dark; clearcoatRadiance *= dark;`);
    };
    material.customProgramCacheKey = () => "duo-ball";
    return uniforms;
}

/* ---------- a connection tube ---------- */
// Turned on a lathe: a flange against the sphere, a neck with a groove, and a lip the line comes out of.
// Measured in line-thicknesses: the line is 1 across from its middle, and the sphere's surface is at height 0.
export const TUBE = 1.42;             // the flange, the widest part
export function tubeShape(T) {
    const cut = [[TUBE, -0.9], [TUBE, 0.12], [TUBE - 0.02, 0.18], [TUBE - 0.08, 0.23], [1.27, 0.26], [1.24, 0.31], [1.23, 0.36], [1.23, 0.74], [1.21, 0.78], [1.15, 0.80], [1.15, 0.90], [1.21, 0.92], [1.24, 0.96], [1.24, 1.30], [1.21, 1.37], [1.15, 1.42], [1.03, 1.44], [0.92, 1.38]];
    return new T.LatheGeometry(cut.map(([r, y]) => new T.Vector2(r, y)), 28);
}
