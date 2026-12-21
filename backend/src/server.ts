import { config } from './config';
import { createApp } from './app';

createApp().listen(config.port, () => console.log(`Found & Lost API listening on :${config.port}`));
