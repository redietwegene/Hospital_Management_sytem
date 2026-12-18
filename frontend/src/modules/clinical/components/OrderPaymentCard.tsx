import { Card, CardContent, CardHeader, FormControlLabel, Stack, Switch, Typography } from "@mui/material";
import { useNotify } from "../../../components/common/notifier-context";
import { errorMessage } from "../../../services/http/errors";
import { useAuth } from "../../auth/auth-context";
import { useOrderPayment, useSetOrderPayment, type OrderCategory } from "../clinical.api";

// Whether cash patients pay for ordered tests before they are done.
export const OrderPaymentCard = () => {
  const { can } = useAuth();
  const notify = useNotify();
  const payment = useOrderPayment();
  const setPayment = useSetOrderPayment();
  const editable = can("billing.price_lists.manage");

  const toggle = async (category: OrderCategory, value: boolean) => {
    if (!payment.data) return;
    try {
      await setPayment.mutateAsync({ ...payment.data, [category]: value });
      notify("Saved. Applies to tests ordered from now on.");
    } catch (err) {
      notify(errorMessage(err), "error");
    }
  };

  return (
    <Card sx={{ mb: 2 }}>
      <CardHeader
        title="Lab & imaging payment"
        subheader="Each test is charged at its own price when the doctor orders it. Emergency, urgent (by triage), insurance, credit and free patients are never made to wait."
      />
      <CardContent>
        {payment.data && (
          <Stack direction={{ xs: "column", sm: "row" }} spacing={3}>
            <FormControlLabel
              control={
                <Switch
                  checked={payment.data.laboratory}
                  disabled={!editable || setPayment.isPending}
                  onChange={(e) => toggle("laboratory", e.target.checked)}
                />
              }
              label="Pay before lab tests"
            />
            <FormControlLabel
              control={
                <Switch
                  checked={payment.data.imaging}
                  disabled={!editable || setPayment.isPending}
                  onChange={(e) => toggle("imaging", e.target.checked)}
                />
              }
              label="Pay before X-ray / ultrasound"
            />
          </Stack>
        )}
        <Typography variant="body2" color="textSecondary" sx={{ mt: 1 }}>
          When off, the tests are done first and the patient pays before leaving.
        </Typography>
      </CardContent>
    </Card>
  );
};
