import { Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { ProtectedRoute, PublicOnly } from "./components/ProtectedRoute";
import { DashboardPage } from "./features/admin/DashboardPage";
import { EmailLogPage } from "./features/admin/EmailLogPage";
import { MembersPage } from "./features/admin/MembersPage";
import { PaymentsPage } from "./features/admin/PaymentsPage";
import { PeriodsPage } from "./features/admin/PeriodsPage";
import { RemindersPage } from "./features/admin/RemindersPage";
import { ReportsPage } from "./features/admin/ReportsPage";
import { SettingsPage } from "./features/admin/SettingsPage";
import { AcceptInvitePage } from "./features/auth/AcceptInvitePage";
import { ForgotPasswordPage } from "./features/auth/ForgotPasswordPage";
import { LoginPage } from "./features/auth/LoginPage";
import { RegisterPage } from "./features/auth/RegisterPage";
import { ResetPasswordPage } from "./features/auth/ResetPasswordPage";
import { MemberHistoryPage } from "./features/member/MemberHistoryPage";
import { MemberHomePage } from "./features/member/MemberHomePage";
import { NotFoundPage } from "./features/NotFoundPage";

export function App() {
  return (
    <Routes>
      <Route element={<PublicOnly />}>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/invite" element={<AcceptInvitePage />} />
      </Route>

      <Route element={<ProtectedRoute adminOnly />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="members" element={<MembersPage />} />
          <Route path="periods" element={<PeriodsPage />} />
          <Route path="payments" element={<PaymentsPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="reminders" element={<RemindersPage />} />
          <Route path="emails" element={<EmailLogPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route path="me" element={<MemberHomePage />} />
          <Route path="me/history" element={<MemberHistoryPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
