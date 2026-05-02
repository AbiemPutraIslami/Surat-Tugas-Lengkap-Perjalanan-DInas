import { initializeApp } from 'firebase/app';
import { getAuth, createUserWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, doc, setDoc } from 'firebase/firestore';
import { readFileSync } from 'fs';

const config = JSON.parse(readFileSync('./firebase-applet-config.json', 'utf8'));
const app = initializeApp(config);
const auth = getAuth(app);
const db = getFirestore(app, config.firestoreDatabaseId);

async function createAdmin() {
  try {
    const email = "admin@sppd.local";
    const password = "admin1";
    
    // Create auth user
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    const uid = userCredential.user.uid;
    console.log("Account created successfully. UID:", uid);
    
    // Set role to admin
    await setDoc(doc(db, 'userRoles', uid), { 
      id: uid, 
      email: email, 
      role: 'admin' 
    });
    console.log("Role set to admin.");
    
    process.exit(0);
  } catch (error) {
    if (error.code === 'auth/email-already-in-use') {
      console.log("Account already exists. Try changing the password and role manually.");
    } else {
      console.error("Error creating account:", error);
    }
    process.exit(1);
  }
}

createAdmin();
