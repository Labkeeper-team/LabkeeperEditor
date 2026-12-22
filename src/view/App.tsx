import { Provider as StoreProvider } from 'react-redux';
import * as Sentry from '@sentry/react';
import { ToastContainer } from 'react-toastify';
import { PersistGate } from 'redux-persist/integration/react';
import './App.scss';
import { persist, store } from './store';
import { RouterProvider } from 'react-router-dom';
import { appRouter } from './routing';
import ScaleWrapper from './components/scaleWrapper';
import { controller } from '../main.tsx';
import { ErrorPage } from './pages/error';

function App() {
    return (
        <Sentry.ErrorBoundary
            showDialog
            beforeCapture={() => {
                controller.onUndefinedError();
            }}
            fallback={({ resetError }) => (
                // GH-398: страница ошибки на языке человека, с обновлением страницы
                <ErrorPage onReload={resetError} />
            )}
        >
            <ScaleWrapper minWidth={1024}>
                <StoreProvider store={store}>
                    <PersistGate loading={undefined} persistor={persist}>
                        <RouterProvider router={appRouter} />
                    </PersistGate>
                    <ToastContainer />
                </StoreProvider>
            </ScaleWrapper>
        </Sentry.ErrorBoundary>
    );
}

export default App;
