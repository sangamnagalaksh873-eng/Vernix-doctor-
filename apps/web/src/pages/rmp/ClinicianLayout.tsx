import { Link, Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import {
  clearAccessToken,
  getAccessToken,
  getAccessTokenRole,
} from '../../api/clinician';

function ClinicianLayout() {
  const navigate = useNavigate();
  if (!getAccessToken()) {
    return <Navigate replace to="/rmp/login" />;
  }
  if (getAccessTokenRole() === 'ADMIN') {
    return <Navigate replace to="/admin" />;
  }

  const signOut = () => {
    clearAccessToken();
    navigate('/rmp/login', { replace: true });
  };

  return (
    <div className="clinician-shell">
      <header className="clinician-nav">
        <Link className="clinician-nav__brand" to="/rmp/queue">
          VINEXA <span>Clinician Portal</span>
        </Link>
        <nav aria-label="Clinician portal">
          <NavLink
            className={({ isActive }) =>
              isActive ? 'clinician-nav__link is-active' : 'clinician-nav__link'
            }
            to="/rmp/queue"
          >
            Case queue
          </NavLink>
        </nav>
        <Button onClick={signOut} size="medium" variant="secondary">
          Sign out
        </Button>
      </header>
      <Outlet />
    </div>
  );
}

export default ClinicianLayout;
