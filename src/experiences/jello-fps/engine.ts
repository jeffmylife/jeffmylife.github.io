import { floatsPerVertex, S, T } from "./abi.mjs";

interface Engine extends WebAssembly.Exports {
  memory: WebAssembly.Memory;
  init(): number;
  reset(gallery: boolean): void;
  poke(x: number, y: number): number;
  step(dt: number, x: number, z: number, yaw: number, pitch: number, input: number): void;
  pack(): void;
  vertexPtr(): number;
  vertexCapacity(): number;
  indexPtr(): number;
  indexCapacity(): number;
  targetPtr(): number;
  targetCount(): number;
  staticVertexPtr(): number;
  staticIndexPtr(): number;
  staticVertices(): number;
  staticIndices(): number;
  roomEnd(): number;
}

export async function loadEngine(signal: AbortSignal) {
  const response = await fetch("/wasm/jello-fps.wasm", { signal });
  if (!response.ok) throw new Error("Simulation unavailable");
  const { instance } =
    response.headers.get("content-type") === "application/wasm"
      ? await WebAssembly.instantiateStreaming(response)
      : await WebAssembly.instantiate(await response.arrayBuffer());
  signal.throwIfAborted();
  const wasm = instance.exports as Engine;
  const memory = wasm.memory.buffer;
  const state = new Float32Array(memory, wasm.init(), S.length);
  return {
    wasm,
    state,
    targets: new Float32Array(memory, wasm.targetPtr(), wasm.targetCount() * T.length),
    vertices: new Float32Array(memory, wasm.vertexPtr(), wasm.vertexCapacity() * floatsPerVertex),
    indices: new Uint16Array(memory, wasm.indexPtr(), wasm.indexCapacity()),
    roomVertices: new Float32Array(memory, wasm.staticVertexPtr(), wasm.staticVertices() * floatsPerVertex),
    roomIndices: new Uint16Array(memory, wasm.staticIndexPtr(), wasm.staticIndices()),
    roomEnd: wasm.roomEnd(),
  };
}
export type Simulation = Awaited<ReturnType<typeof loadEngine>>;
