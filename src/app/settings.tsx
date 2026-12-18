import { useState } from "react";
import { Platform, Share, Text } from "react-native";
import { router } from "expo-router";
import {
  Button,
  Card,
  Field,
  Notice,
  Screen,
  styles,
  Title,
  useAction,
} from "../components/ui";
import { useAuth } from "../providers/AuthProvider";
import { useWedding } from "../providers/WeddingProvider";
import { requireBackend } from "../services/backend";
export default function Settings() {
  const auth = useAuth();
  const { canManage, familyEnabled, reload, wedding, resetDemo } = useWedding();
  const action = useAction();
  const [name, setName] = useState("");
  const [remove, setRemove] = useState("");
  const [inviteFor, setInviteFor] = useState("");
  const [invite, setInvite] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <Screen>
      <Button title="חזרה לבית" secondary onPress={() => router.replace("/")} />
      <Title>הגדרות המרחב שלנו</Title>
      <Card>
        <Text style={styles.heading}>המרחב, בדיוק שלכם</Text>
        {canManage && (
          <Button
            title="עריכת פרטי החתונה"
            secondary
            onPress={() => router.push("/wedding-details")}
          />
        )}
        <Button
          title="מסמכים וחוזים"
          secondary
          onPress={() => router.push("/documents")}
        />
        <Button
          title="ניהול החשבון והמרחב"
          secondary
          onPress={() => router.push("/account")}
        />
        <Button
          title="פרטיות ועזרה"
          secondary
          onPress={() => router.push("/privacy")}
        />
      </Card>
      <Card>
        <Text style={styles.heading}>גישה מהירה ובטוחה</Text>
        <Text style={styles.text}>
          התחברות נשמרת במכשיר. הזיהוי הביומטרי מוסיף נעילה מקומית בפתיחה ובחזרה
          מרקע.
        </Text>
        <Button
          title={
            auth.biometric ? "ביטול נעילה ביומטרית" : "הפעלת Face ID / Touch ID"
          }
          disabled={action.busy || auth.isDemo || Platform.OS === "web"}
          onPress={() => {
            void action.run(() => auth.setBiometric(!auth.biometric));
          }}
        />
        <Text style={styles.muted}>
          דורש חשבון אמיתי ומכשיר תומך. לבדיקת Face ID נדרשת בניית פיתוח
          ייעודית, מעבר ל־ בתצוגת הדפדפן.
        </Text>
      </Card>
      <Card>
        <Text style={styles.heading}>פגישות ותזכורות</Text>
        <Button
          title="ניהול התזכורות במכשיר"
          secondary
          onPress={() => router.navigate("/reminders")}
        />
      </Card>
      {canManage && (
        <Card>
          <Text style={styles.heading}>הזמנות למרחב</Text>
          <Text style={styles.muted}>
            כל קוד מיועד לאדם אחד ותקף לשבעה ימים. לאחר ההרשמה בוחרים הצטרפות
            לחתונה ומזינים את הקוד.
          </Text>
          <Button
            title="קוד לבן או בת הזוג"
            secondary
            disabled={auth.isDemo || action.busy}
            onPress={() => {
              void action.run(async () => {
                setInvite("");
                const { data, error } = await requireBackend().rpc(
                  "create_invite",
                  { p_wedding_id: wedding?.id },
                );
                if (error)
                  throw Error(
                    "לא ניתן ליצור הזמנה. בדקו שאתם בעלי החתונה ושיש מקום לשותף נוסף.",
                  );
                setInviteFor("בן או בת הזוג");
                setInvite(data);
              });
            }}
          />
          {familyEnabled && (
            <>
              <Text style={styles.heading}>בני משפחה</Text>
              <Text style={styles.muted}>
                בני משפחה יכולים לצפות ולערוך משימות, פגישות, מוזמנים, ספקים,
                תשלומים ומסמכים. רק בני הזוג מנהלים את פרטי החתונה, יעד התקציב
                והגישה למרחב.
              </Text>
              <Field
                label="שם בן המשפחה שיופיע במשימות ובפגישות"
                value={name}
                maxLength={60}
                editable={!action.busy}
                onChangeText={(v) => {
                  setName(v);
                  setInvite("");
                }}
              />
              <Button
                title="יצירת קוד לבן משפחה"
                disabled={!name.trim() || action.busy}
                onPress={() =>
                  void action.run(async () => {
                    setInvite("");
                    const { data, error } = await requireBackend().rpc(
                      "create_family_invite",
                      { p_wedding_id: wedding?.id, p_name: name.trim() },
                    );
                    if (error)
                      throw Error(
                        "יצירת הקוד נכשלה. בדקו שהשם אינו בשימוש ונסו שוב.",
                      );
                    setInviteFor(name.trim());
                    setInvite(data);
                  })
                }
              />
            </>
          )}
          {!!invite && (
            <>
              <Text style={styles.heading}>קוד עבור {inviteFor}</Text>
              <Text selectable style={styles.text}>
                {invite}
              </Text>
              <Button
                title="שיתוף קוד"
                secondary
                onPress={() => {
                  void action.run(async () => {
                    await Share.share({
                      message: `הזמנה למרחב החתונה שלנו באפליקציית ביחד. לאחר הרשמה בוחרים הצטרפות לחתונה ומזינים את הקוד: ${invite}`,
                    });
                  });
                }}
              />
            </>
          )}
        </Card>
      )}
      {canManage &&
        wedding?.family?.map((member) => (
          <Card key={member.slot}>
            <Text style={styles.heading}>{member.name} · בן משפחה</Text>
            {remove === member.slot && (
              <>
                <Text style={styles.muted}>
                  הגישה תבוטל והמשימות והפגישות יעברו לבני הזוג.
                </Text>
                <Button secondary title="ביטול" onPress={() => setRemove("")} />
              </>
            )}
            <Button
              secondary
              disabled={action.busy}
              title={remove === member.slot ? "אישור הסרה" : "הסרת גישה"}
              onPress={() => {
                if (remove !== member.slot) {
                  setRemove(member.slot);
                  return;
                }
                void action.run(async () => {
                  const { error } = await requireBackend().rpc(
                    "remove_family_member",
                    { p_wedding_id: wedding.id, p_slot: member.slot },
                  );
                  if (error) throw Error("ההסרה נכשלה. נסו שוב.");
                  setRemove("");
                  setInvite("");
                  await reload();
                });
              }}
            />
          </Card>
        ))}
      <Notice text={action.message} error />
      {auth.isDemo ? (
        <Card>
          <Text style={styles.heading}>כלי פיתוח</Text>
          <Text style={styles.muted}>
            מחוברים אוטומטית. לא נוצרים טוקנים מדומים ולא נשלחים נתוני הדגמה
            לענן.
          </Text>
          <Button
            title={
              confirmReset
                ? "אישור איפוס הנתונים המקומיים"
                : "איפוס וחזרה להגדרה הראשונית"
            }
            secondary
            disabled={action.busy}
            onPress={() => {
              if (!confirmReset) setConfirmReset(true);
              else void action.run(resetDemo);
            }}
          />
        </Card>
      ) : (
        <Button
          title="יציאה מהחשבון במכשיר הזה"
          secondary
          busy={action.busy}
          onPress={() => {
            void action.run(auth.signOut);
          }}
        />
      )}
    </Screen>
  );
}
