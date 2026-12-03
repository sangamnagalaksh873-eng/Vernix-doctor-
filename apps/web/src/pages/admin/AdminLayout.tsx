import { Link, Navigate, Outlet, useNavigate } from 'react-router-dom';
import { clearAccessToken, getAccessToken, getAccessTokenRole } from '../../api/clinician';
import { Button } from '../../components/ui/Button';

function AdminLayout() {
  const navigate = useNavigate();

  if (!getAccessToken() || getAccessTokenRole() !== 'ADMIN') {
    return <Navigate replace to="/rmp/login" />;
  }

  const signOut = () => {
    clearAccessToken();
    navigate('/rmp/login', { replace: true });
  };

  return (
    <div className="admin-shell">
      <header className="admin-nav">
        <Link className="admin-nav__brand" to="/admin">
          VINEXA <span>Operations &amp; Security</span>
        </Link>
        <span className="admin-nav__role">ADMIN WORKSPACE</span>
        <Button onClick={signOut} size="medium" variant="secondary">
          Sign out
        </Button>
      </header>
      <Outlet />
    </div>
  );
}

export default AdminLayout;
