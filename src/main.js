import { mount } from 'svelte';
import App from './App.svelte';
import './style.css';
mount(App,{target:document.getElementById('app')});
if(import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load',()=>navigator.serviceWorker.register(new URL('./sw.js',document.baseURI)).catch(console.warn));
}
