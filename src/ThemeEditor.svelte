<script>
 import {paletteFromPreset,paletteErrors,normalizePalette,resolveTheme,paletteStyle} from './themes.js';
 export let saved,highContrast=false,onSave;
 let original=saved,draft=normalizePalette(saved);
 const fields=[['background','Background'],['text','Text'],['button','Button colour'],['buttonText','Button text']];
 $: if(saved!==original){original=saved;draft=normalizePalette(saved);}
 $: errors=paletteErrors(draft);
 $: changed=fields.some(([key])=>draft[key]!==saved?.[key]);
 $: preview=paletteStyle(resolveTheme({theme:'custom',customPalette:errors.length?saved:draft}).palette);
 function update(key,value){draft={...draft,[key]:value};}
 function apply(){if(!errors.length)onSave(normalizePalette(draft));}
</script>

<div class="theme-editor">
 <div class="theme-start">
  <span class="muted">Start from</span>
  <div class="theme-presets">
   <button class="secondary" onclick={()=>draft=paletteFromPreset('light')}>Light</button>
   <button class="secondary" onclick={()=>draft=paletteFromPreset('dark')}>Black</button>
   <button class="secondary" onclick={()=>draft=paletteFromPreset('forest')}>Forest</button>
  </div>
 </div>
 {#each fields as [key,label]}
  <label class="colour-field">
   <span>{label}</span>
   <span class="colour-value"><span aria-hidden="true">{draft[key].toUpperCase()}</span><input type="color" aria-label={label} value={draft[key]} oninput={e=>update(key,e.currentTarget.value)} onchange={e=>update(key,e.currentTarget.value)} /></span>
  </label>
 {/each}
 <div class="theme-preview" style={preview}>
  <span class="theme-preview-word">worddrift<span>.</span></span>
  <span class="muted">Change one letter at a time.</span>
  <span class="primary">Submit word</span>
 </div>
 {#if errors.length}
  <div class="theme-errors" role="status">{#each errors as message}<p>{message}</p>{/each}<p>Preview shows your saved colours until contrast is sufficient.</p></div>
 {/if}
 {#if highContrast}<p class="muted">High contrast takes priority in the app. Turn it off to use your custom colours.</p>{/if}
 <div class="button-row">
  <button class="secondary" disabled={!changed} onclick={()=>draft=normalizePalette(saved)}>Undo changes</button>
  <button class="primary" disabled={!!errors.length||!changed} onclick={apply}>Apply colours</button>
 </div>
</div>
