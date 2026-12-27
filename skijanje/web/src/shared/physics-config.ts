/**
 * Oblik datoteke shared/fizika.json. Konstante su u podacima jer ih čitaju i TypeScript i GDScript;
 * skupine i nazive uređuje modul `physics`, a obje izvedbe moraju dati isti trag gibanja.
 */
export type PhysicsConfig = Readonly<Record<string, number>>;
