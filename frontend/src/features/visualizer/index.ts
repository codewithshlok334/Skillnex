import { sequenceAlgorithms } from './sequences';
import { advancedAlgorithms } from './advanced';
import { structureAlgorithms } from './structures';
import type { Algorithm } from './types';
export const VISUALIZER_NAME = 'AlgoTheatre';
export const algorithms: Algorithm[] = [...sequenceAlgorithms, ...advancedAlgorithms, ...structureAlgorithms];
export type { Algorithm, TraceFrame, Language, Category, Tone } from './types';
