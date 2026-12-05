import {isNativeApp} from './platform.js';
const config=isNativeApp?null:globalThis.__BARDEN_WEB__;
export const webDeployment=!!config;
export const localWeb=webDeployment&&config.mode==='local';
export const onlineServices=!localWeb;
export const webVersion=webDeployment?config.version:'';
