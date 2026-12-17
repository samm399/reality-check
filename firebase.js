// FIREBASE INITIALIZATION

const firebaseConfig = {
    apiKey: "AIzaSyBO4-eYzRee_eHqeHqZC5Se8ep_OAALOl8",
    authDomain: "reality-check-africa-2.firebaseapp.com",
    projectId: "reality-check-africa-2",
    storageBucket: "reality-check-africa-2.firebasestorage.app",
    messagingSenderId: "297113612534",
    appId: "1:297113612534:web:51c1ab5cd886790eb83cd7",
    measurementId: "G-L01SMC7PNY"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);

// Initialize Authentication
const auth = firebase.auth();
const db = firebase.firestore();

console.log("Firebase connected successfully!");