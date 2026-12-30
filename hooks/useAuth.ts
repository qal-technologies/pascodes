"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase";

export function useAuth(requireAdmin: boolean = false) {
    const [user, setUser] = useState<User | null>(null);
    const [loading, setLoading] = useState(true);
    const router = useRouter();

    useEffect(() => {
        let active = true;
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            if (!active) return;
            if (!currentUser) {
                setUser(null);
                setLoading(false);
                if (requireAdmin) router.replace("/admin/login");
                return;
            }

            if (requireAdmin) {
                try {
                    const snapshot = await getDoc(doc(db, "users", currentUser.uid));
                    const isAdmin = snapshot.exists() && snapshot.data()?.role === "admin";
                    if (!isAdmin) {
                        await signOut(auth);
                        if (!active) return;
                        setUser(null);
                        setLoading(false);
                        router.replace("/admin/login");
                        return;
                    }
                } catch (error) {
                    console.error("Unable to verify administrator access:", error);
                    await signOut(auth);
                    if (!active) return;
                    setUser(null);
                    setLoading(false);
                    router.replace("/admin/login");
                    return;
                }
            }

            if (!active) return;
            setUser(currentUser);
            setLoading(false);
        });

        return () => {
            active = false;
            unsubscribe();
        };
    }, [requireAdmin, router]);

    return { user, loading };
}
