import { Route, Routes } from 'react-router-dom';
import HomePage from './pages/HomePage';
import MarketPage from './pages/MarketPage';
import MarketCardPage from './pages/MarketCardPage';
import HelpPage from './pages/HelpPage';
import CommentsPage from './pages/CommentsPage';
import './styles.css';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/market" element={<MarketPage />} />
      <Route path="/market/card/:key" element={<MarketCardPage />} />
      <Route path="/help" element={<HelpPage />} />
      <Route path="/comments" element={<CommentsPage />} />
      <Route path="*" element={<HomePage />} />
    </Routes>
  );
}
