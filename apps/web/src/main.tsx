import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import './index.css';
import { installInputModality } from './lib/inputModality';
import { installNoPinchZoom } from './lib/noPinchZoom';
import { installViewportGap } from './lib/viewportGap';

installInputModality();
installNoPinchZoom();
installViewportGap();

const queryClient = new QueryClient();
const root = document.getElementById('root');
if (!root) throw new Error('#root missing');

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
