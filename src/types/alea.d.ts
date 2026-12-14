declare module "alea" {
  interface AleaPrng {
    (): number;
    next(): number;
    uint32(): number;
    fract53(): number;
    exportState(): [number, number, number, number];
    importState(state: [number, number, number, number]): void;
  }
  function Alea(...seed: Array<string | number>): AleaPrng;
  export default Alea;
}
