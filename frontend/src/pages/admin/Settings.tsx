import DashboardLayout from '../../components/layout/DashboardLayout';
import { ADMIN_NAV } from './WebsiteManagement';
import { AccountSettings } from '../portal/shared';

/** Admin account settings: profile, password, optional TOTP 2FA. */
export default function AdminSettings() {
  return (<DashboardLayout role="admin" title="Account Settings" nav={ADMIN_NAV}>
    <AccountSettings />
  </DashboardLayout>);
}
