import { SuspenseLoader } from '../../components/suspenseLoader';

/** GH-325: пока код входа обменивается на сессию, вместо пустой страницы индикатор */
export const CodePage = () => <SuspenseLoader />;
