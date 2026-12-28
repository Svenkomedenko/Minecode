import { type ActorModels, SkierFigure, type SkierActor, type SkierActorOptions } from './skier';

export { createCrowd, type Crowd, type CrowdDriver } from './crowd';
export type { ActorModels, SkierActor, SkierActorOptions } from './skier';

/** Skijaš s kosturom; položaj tijela računa se iz stanja simulacije. Pozivatelj sam dodaje `object` u scenu. */
export function createSkierActor(models: ActorModels, o: SkierActorOptions): SkierActor {
  return new SkierFigure(models, o);
}
