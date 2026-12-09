import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/fonts.css';
import './styles/win7-aero.css';
import './styles/qq2010.css';
import './styles/qqmusic.css';
import './styles/safe360.css';
import './styles/meitu.css';
import './director/director.css';
import { initUmamiAnalytics } from './utils/umami';
import App from './App';

initUmamiAnalytics();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
