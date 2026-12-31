/* ======================================================
   DUO NETWORK: THE ICE
   The surface js/duoNetwork3d.js puts on its lines. It starts as the drawing library's own
   shiny metal; the short pieces of graphics-card code below are slotted into it. They run
   once for every pixel of a line, which is what lets a colour creep along it, or the line
   itself grow, with a ragged frozen edge.

   iceTube(T, clock, length, seed) returns { material, uniforms }.
   The uniforms are the dials the globe turns, all { value }:
     uOld, uNew : the colour being covered, and the one spreading over it
     uFront     : how far it has got, 0 to 1
     uEnds      : which ends it spreads from (1 or 0 for each)
     uGrow      : how much of the line is out of its two players, 0 to 1
     uR         : the line's thickness
     uTips      : its thickness where it enters each of its two spheres
     uIce       : 0 polished metal, 1 frozen (cracks, facets, a light moving inside)
     uDrain     : 1 turns the old colour to black glass
     uGlint     : a gleam running along the line
====================================================== */

// Repeatable "random" patterns: soft lumps, and cells with straight sides (which is what makes it look like ice and not paint).
const PATTERNS = `
float h1(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h3(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float lumps(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// xyz: a tilt of its own for every cell. w: the distance to the nearest crack.
vec4 cells(vec3 p) {
    vec3 i = floor(p - .5), f = p - i, id = vec3(0.); float a = 9., b = 9.;
    for (int x = 0; x <= 1; x++) for (int y = 0; y <= 1; y++) for (int z = 0; z <= 1; z++) {        // the eight nearest: enough for ice, and quick
        vec3 g = vec3(x, y, z), o = h3(i + g) * .7 + .15, r = g + o - f; float d = dot(r, r);
        if (d < a) { b = a; a = d; id = o; } else if (d < b) b = d;
    }
    return vec4(id - .5, sqrt(b) - sqrt(a));
}`;

const LINE_LOOK = `
float iced = 0., rime = 0., glow = 0.; vec4 cell = vec4(0., 0., 0., 1.);
{
    float a = vAlong * uLen, b = uLen - a;                                   // how far this spot is from each player
    // needles of ice run ahead of a moving edge, so it is ragged
    float rag = 0.;
    if (uFront < 1. || uGrow < 1.) rag = lumps(vSpot * vec3(70.) + uSeed) * .5 + pow(lumps(vec3(vRound.xy * 3.4, min(a, b) * 9. + uSeed)), 3.) * 1.3;
    if (uGrow < 1.) {                                                        // the line itself is growing, or drawing back
        float out_ = uGrow * (uLen * .5 + .15) - .15 + rag * .15 - min(a, b);
        if (out_ < 0.) discard;
        rime = exp(-out_ / .05) * (1. - smoothstep(.95, 1., uGrow));
    }
    if (uFront >= 1.) iced = 1.;
    else {
        float reach = dot(uEnds, vec2(1.)) > 1.5 ? .5 : 1.;
        float far = uFront * (uLen * reach + .16) - .16 + rag * .15;
        float d = max(uEnds.x > .5 ? far - a : -9., uEnds.y > .5 ? far - b : -9.);
        iced = smoothstep(0., .006, d);
        rime = max(rime, iced * exp(-max(d, 0.) / .055) * smoothstep(0., .04, uFront) * (1. - smoothstep(.94, 1., uFront)));      // white hoar frost just behind the edge
    }
    vec3 before = mix(uOld, vec3(.006, .006, .009), uDrain);
    vec3 look = mix(before, uNew, iced);
    float frozen = max(uIce * iced, rime);
    if (frozen > .01) {
        cell = cells(vec3(vRound.xy * 1.15, a * 15.) + uSeed);           // long plates of ice, lying along the line
        float crack = 1. - smoothstep(0., .07, cell.w);
        look *= mix(1., .4 + .65 * h1(cell.xyz * 91.), uIce * iced);        // every facet a slightly different depth of the same colour
        look = mix(look, uPale, uIce * iced * crack * .22);
        look = mix(look, vec3(.86, .93, 1.), rime * (.45 + .55 * crack));
        // a light that wanders along inside the ice
        float w = fract(uTime * .16 + uSeed) * 1.5 - .25, near = abs(vAlong - w);
        glow = uIce * iced * (.015 + .34 * exp(-near * near * 120.)) * (.45 + 1.2 * crack);
    }
    if (uGlint > .01) { float w = fract(uTime * .13 + uSeed) * 2.4 - .3, n = (uEnds.x > .5 ? vAlong : 1. - vAlong) - w; glow += uGlint * iced * .42 * exp(-n * n * 210.); }
    diffuseColor.rgb = look;
}`;

export function iceTube(T, clock, length, seed) {
    const uniforms = {
        uOld: { value: new T.Color(0) }, uNew: { value: new T.Color(0) }, uPale: { value: new T.Color(0xffffff) }, uEnds: { value: new T.Vector2(1, 1) },
        uFront: { value: 1 }, uGrow: { value: 0 }, uR: { value: 0.01 }, uTips: { value: new T.Vector2(0.01, 0.01) }, uLen: { value: length }, uIce: { value: 0 }, uDrain: { value: 0 }, uGlint: { value: 0 },
        uRough: { value: 0.2 }, uSeed: { value: seed }, uTime: clock
    };
    const material = new T.MeshPhysicalMaterial({ color: 0xffffff, metalness: 1, roughness: 0.3, envMapIntensity: 1.1, transparent: true });
    const dials = Object.entries(uniforms).map(([k, u]) => `uniform ${typeof u.value === "number" ? "float" : u.value.isVector2 ? "vec2" : "vec3"} ${k};`).join("\n");
    const shared = `#include <common>\n${dials}\nvarying vec3 vSpot; varying vec3 vRound; varying float vAlong;`;
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        // The line is built 0.01 thick and set to its real thickness here. It thins towards its tip
        // while it is still growing, and slims down where it enters a crowded sphere (uTips).
        shader.vertexShader = shader.vertexShader
            .replace("#include <common>", shared)
            .replace("#include <begin_vertex>", `#include <begin_vertex>
        vAlong = uv.x; vRound = vec3(cos(uv.y * 6.2832), sin(uv.y * 6.2832), 0.);
        { float a = uv.x * uLen, b = uLen - a, e = min(a, b), tip = max(uGrow * (uLen * .5 + .15) - e, 0.);
          float r = min(mix(uTips.x, uR, smoothstep(.07, .34, a)), mix(uTips.y, uR, smoothstep(.07, .34, b))) * (uGrow < 1. ? mix(.35, 1., smoothstep(0., .1, tip)) : 1.);
          transformed += normal * (r - .01); vSpot = transformed; }`);
        shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", shared + PATTERNS)
            .replace("#include <color_fragment>", `#include <color_fragment>\n${LINE_LOOK}`)
            .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor = mix(uRough, .75, rime);`)
            .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .1, rime);`)
            .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\nif (uIce * iced > .01) normal = normalize(normal + (uIce * iced * .42) * cell.xyz);`)
            .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance += mix(uNew, uPale, .35) * glow + vec3(.5, .62, .75) * rime * .35;`);
    };
    material.customProgramCacheKey = () => "duo-line";     // one compiled program, shared by every line
    return { material, uniforms };
}
