import './style.css';
import { demoLibrary } from './songs';
import { startApp } from './ui/app';

const root = document.getElementById('app');
if (root) startApp(root, demoLibrary());
