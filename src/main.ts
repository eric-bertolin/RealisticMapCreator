import { mount } from 'svelte';
import Programa from './telas/Programa.svelte';
import './telas/estilo.css';
import { textos } from './textos';

document.title = textos.titulo;
mount(Programa, { target: document.getElementById('programa')! });
