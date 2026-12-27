precision highp float;
// generated from the Blender material "EXT2_Skirt"; same maths, node for node
varying vec2 vBUv;
varying float v_h;
uniform sampler2D t_sea;
uniform vec3 p_foam_col;
uniform float p_gain;
float ss(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
void main() {
  vec3 n1 = vec3((vec3(vBUv, 0.0)).x, (vec3(vBUv, 0.0)).y, 0.0);
  vec4 n2 = texture2D(t_sea, (n1).xy);
  float n3 = (n2.rgb).y * 0.62;
  float n4 = n3 + v_h;
  float n5 = ss(0.8, 1.25, n4);
  float n6 = n5 * 0.88;
  vec3 n7 = p_foam_col * p_gain;
  gl_FragColor = vec4(n7, n6);
  #include <tonemapping_fragment>
  #include <encodings_fragment>
}
