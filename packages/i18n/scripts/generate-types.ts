import { readFileSync, writeFileSync } from 'node:fs';

import { GENERATED_TYPES, renderSourceMessageTypes, SOURCE_CATALOGUE } from './render-types';

writeFileSync(GENERATED_TYPES, renderSourceMessageTypes(readFileSync(SOURCE_CATALOGUE, 'utf8')));
