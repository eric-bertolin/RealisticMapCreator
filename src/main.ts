import { mount } from 'svelte';
import GloboDeTeste from './telas/GloboDeTeste.svelte';
import './telas/estilo.css';
import { textos } from './textos';

document.title = textos.titulo;
mount(GloboDeTeste, { target: document.getElementById('programa')! });
