varying vec2 vBUv;
attribute float _az;
varying float v_az;
attribute float _ds;
varying float v_ds;
attribute float _rr;
varying float v_rr;
void main() {
  vBUv = vec2(uv.x, 1.0 - uv.y); // back to bottom-left origin; load the data textures with flipY = true
  v_az = _az;
  v_ds = _ds;
  v_rr = _rr;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
