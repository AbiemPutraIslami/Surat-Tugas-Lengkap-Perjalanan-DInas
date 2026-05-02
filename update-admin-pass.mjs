import admin from 'firebase-admin';

async function main() {
  try {
    admin.initializeApp({
      credential: admin.credential.applicationDefault()
    });

    const email = 'admin@sppd.local';
    
    // get user by email
    const userRecord = await admin.auth().getUserByEmail(email);
    
    // update password
    await admin.auth().updateUser(userRecord.uid, {
      password: 'admin1'
    });
    
    console.log('Successfully updated password for admin@sppd.local');
    process.exit(0);
  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

main();
