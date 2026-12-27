varying vec2 vBUv;
attribute float _fade;
varying float v_h;
void main() {
  vBUv = vec2(uv.x, 1.0 - uv.y); // back to bottom-left origin; load the data textures with flipY = true
  v_h = _fade;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
