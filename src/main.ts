import { mount } from 'svelte';
import Planeta from './telas/Planeta.svelte';
import './telas/estilo.css';
import { textos } from './textos';

document.title = textos.titulo;
mount(Planeta, { target: document.getElementById('programa')! });
