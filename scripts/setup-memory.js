import {pipeline,env} from '@huggingface/transformers';
import {resolve,join} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
import {embeddingModel} from '../embeddings.js';

const directory=resolve(process.argv[2]||'data/models');
mkdirSync(directory,{recursive:true,mode:0o700});env.cacheDir=directory;
const model=await pipeline('feature-extraction',embeddingModel.id,{revision:embeddingModel.revision,dtype:'q8',device:'cpu',session_options:{intraOpNumThreads:1,interOpNumThreads:1}});
const result=await model(['query: remembered preferences','passage: Preferensi bahasa Indonesia.'],{pooling:'mean',normalize:true});
if(result.dims[1]!==embeddingModel.dimensions)throw Error('Embedding dimensions did not match.');
writeFileSync(join(directory,'model.json'),JSON.stringify(embeddingModel)+'\n',{mode:0o600});
await model.dispose();console.log('Local memory model installed and verified.');
