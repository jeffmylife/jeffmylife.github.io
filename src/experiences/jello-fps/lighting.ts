// World-space positions shared by the projected pool, atmospheric shaft
// and illuminated rain. The motion is subdued while focus is active.
export const floodlights = `
vec3 fixture(float side) {
  return vec3(8.48*side,7.36,-8.85);
}
vec3 landing(float side) {
  float t=effects.x*.58+side*.91;
  return vec3(side*(1.48+1.92*sin(t)),0.,-3.1+2.35*cos(t*.81));
}
vec3 beamTint(float side) {
  return side < 0. ? vec3(.56,.59,1.) : vec3(.22,.79,1.);
}
`;
