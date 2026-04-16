const express = require('express');
const app = express();
const port = 3000;
app.use(express.json());
const mysql2 = require('mysql2');
const cors = require('cors');
app.use(cors());    
const bodyParser = require('body-parser');
app.use(bodyParser.json());
const ejs = require('ejs');
app.set('view engine', 'ejs');
app.use(express.static('public'));   
const bcrypt = require('bcrypt');
app.use(express.urlencoded({ extended: true }));
const session = require('express-session');
app.use(session({
  secret: 'your-secret-key',
  resave: false,
  saveUninitialized: true
}));  

const connection = mysql2.createConnection({
  host: 'localhost',
  user  : 'root',
  password  : '',
  database  : 'motofin_lite'
}); 
connection.connect((err) => {
  if (err) {
    console.error('Error connecting to the database:', err);
    return;
  }         
    console.log('Connected to the database');
});

app.get('/login', (req, res) => {
  res.render('login');
});
app.get('/register', (req, res) => {
  res.render('register');
});
app.get("/apply-loan", (req, res) => {

    if (!req.session.user) {
        return res.redirect("/login");
    }

    res.render("apply-loan", {
        user: req.session.user
    });
});
app.get('/payment', (req, res) => {
  res.render('payment');
});

app.post("/register", (req, res) => {
  const { full_name, national_id, phone, password, location } = req.body;

  console.log("BODY:", req.body);

  const sql = `
    INSERT INTO users (full_name, national_id, phone, password, location)
    VALUES (?, ?, ?, ?, ?)
  `;

  connection.query(
    sql,
    [full_name, national_id, phone, password, location],
    (err, result) => {
      if (err) {
        console.log("MYSQL ERROR FULL:", err);
        return res.send("Database error: " + err.sqlMessage);
      }

      res.redirect("/login");
    }
  );
});

app.post("/login", (req, res) => {

  const sql = "SELECT * FROM users WHERE phone = ?";

  connection.query(sql, [req.body.phone], (err, results) => {

    if (err) {
      console.error("Database error:", err);
      return res.send("Database error: " + err.sqlMessage);
    }

    if (results.length === 0) {
      return res.send("Invalid phone number or password");
    }

    const user = results[0];

    // ✅ CHECK PASSWORD (bcrypt recommended)
    const isMatch = bcrypt.compareSync(req.body.password, user.password);

   

    // ✅ SAVE SESSION
    req.session.user = user;

    // 🚀 REDIRECT BASED ON ROLE
    switch (user.role) {

      case "admin":
        return res.redirect("/admin");

      case "rider":
        return res.redirect("/rider");

      case "investor":
        return res.redirect("/investor");

      default:
        return res.send("Invalid role in database");
    }

  });
});

app.get("/rider/:id", (req, res) => {

    const riderId = req.params.id;

    const sql = "SELECT * FROM users WHERE id = ?";

    connection.query(sql, [riderId], (err, result) => {

        if (err) {
            console.error(err);
            return res.send("Error loading user");
        }

        if (result.length === 0) {
            return res.send("User not found");
        }

        res.render("rider", {
            user: result[0]   
        });

    });

});
app.get('/payment-history', (req, res) => {

    res.render('payment-history');
});

app.get("/logout", (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.send("Error logging out");
        }
        res.redirect("/login");
    });
});

app.post("/apply-loan", (req, res) => {

    if (!req.session.user) {
        return res.redirect("/login");
    }

    const rider_id = req.session.user.id;

    const principal = Number(req.body.principal_amount);
    const repayment_plan = req.body.repayment_plan;
    const duration = Number(req.body.duration_days);

    const interest_rate = 10;

    const interest = (principal * interest_rate) / 100;
    const total_amount = principal + interest;
    const installment_amount = total_amount / duration;

    const sql = `
        INSERT INTO loans 
        (rider_id, total_amount, interest_rate, repayment_plan, installment_amount, duration_days, status)
        VALUES (?, ?, ?, ?, ?, ?, 'pending')
    `;

    connection.query(sql,
        [
            rider_id,
            total_amount,
            interest_rate,
            repayment_plan,
            installment_amount,
            duration
        ],
        (err, result) => {

            if (err) {
                console.error(err);
                return res.send("Loan error: " + err.sqlMessage);
            }

            res.redirect("/rider-loans");
        }
    );
});

app.post("/pay-loan", (req, res) => {

    if (!req.session.user) {
        return res.redirect("/login");
    }

    const rider_id = req.session.user.id;
    const loan_id = req.body.loan_id;
    const amount_paid = Number(req.body.amount_paid);
    const payment_method = req.body.payment_method || "simulation";

    if (!loan_id || !amount_paid) {
        return res.send("Missing payment data");
    }

    const sql = `
        INSERT INTO payments 
        (loan_id, rider_id, amount_paid, payment_method, payment_date)
        VALUES (?, ?, ?, ?, NOW())
    `;

    connection.query(
        sql,
        [loan_id, rider_id, amount_paid, payment_method],
        (err) => {

            if (err) {
                console.error("PAYMENT ERROR:", err.sqlMessage);
                return res.send("Payment failed: " + err.sqlMessage);
            }

            res.send("Payment successful");
        }
    );
});
app.get("/payments/:loan_id", (req, res) => {

    const loan_id = req.params.loan_id;

    const sql = `
        SELECT * FROM payments
        WHERE loan_id = ?
        ORDER BY payment_date DESC
    `;

    connection.query(sql, [loan_id], (err, results) => {

        if (err) {
            return res.send("Error loading payments");
        }

        res.render("payments", { payments: results });
    });
});

app.get("/rider-list", (req, res) => {
    const sql = `
        SELECT * FROM users 
        WHERE role = 'rider'
        ORDER BY id DESC
    `;

    connection.query(sql, (err, results) => {
        if (err) {
            console.error(err);
            return res.send("Error loading riders");
        }

        res.render("rider-list", {
            users: results
        });
    });
});

app.get("/loan-view", (req, res) => {

    const sql = `
        SELECT 
            l.id,
            l.rider_id,
            u.full_name,
            l.total_amount,
            l.interest_rate,
            l.repayment_plan,
            l.installment_amount,
            l.duration_days,
            l.status,
            l.created_at
        FROM loans l
        JOIN users u ON l.rider_id = u.id
        ORDER BY l.created_at DESC
    `;

    connection.query(sql, (err, results) => {

        if (err) {
            console.error("Loan View Error:", err);
            return res.status(500).send("Error loading loan data");
        }

        res.render("loan-view", {
            loans: results || []
        });

    });
});

app.get("/users", (req, res) => {

    const sql = "SELECT * FROM users ORDER BY id DESC";

    connection.query(sql, (err, results) => {

        if (err) {
            console.error(err);
            return res.send("Error loading users");
        }

        res.render("users", { users: results }); 
        // 👆 matches user.ejs
    });
});

app.get("/payment-history/:loanId", (req, res) => {
    const loanId = req.params.loanId;

    // Summary query
    const sqlSummary = `
        SELECT 
            COALESCE(SUM(amount_paid), 0) AS total_paid,
            COUNT(*) AS payments_count
        FROM payments
        WHERE loan_id = ?
    `;

    // Loan status query
    const sqlStatus = `SELECT status FROM loans WHERE id = ?`;

    // Payment details query
    const sqlDetails = `
        SELECT id, amount_paid, payment_method, payment_date
        FROM payments
        WHERE loan_id = ?
        ORDER BY payment_date DESC
    `;

    connection.query(sqlSummary, [loanId], (err, summaryResults) => {
        if (err) {
            console.error(err);
            return res.send("Error loading payment summary");
        }

        const summary = summaryResults[0] || { total_paid: 0, payments_count: 0 };

        connection.query(sqlStatus, [loanId], (err, statusResults) => {
            if (err) {
                console.error(err);
                return res.send("Error loading loan status");
            }

            const status = statusResults[0] ? statusResults[0].status : "Unknown";

            connection.query(sqlDetails, [loanId], (err, detailResults) => {
                if (err) {
                    console.error(err);
                    return res.send("Error loading payment details");
                }

                // ✅ Pass all variables into the template
                res.render("payment-history", {
                    totalPaid: summary.total_paid,
                    paymentsCount: summary.payments_count,
                    loanStatus: status,
                    payments: detailResults || []
                });
            });
        });
    });
});

app.get('/rider-loans', (req, res) => {
    res.render('rider-loans');
});

app.get("/rider-loans/:riderId", (req, res) => {

    const riderId = req.params.riderId;

    const sql = `
        SELECT id, total_amount, interest_rate, repayment_plan,
               installment_amount, duration_days, status, created_at
        FROM loans
        WHERE rider_id = ?
        ORDER BY created_at DESC
    `;

    connection.query(sql, [riderId], (err, results) => {

        if (err) {
            console.error(err);
            return res.send("Error loading loans");
        }

        // ✅ THIS IS THE FIX (you must pass loans)
        res.render("rider-loans", {
            loans: results
        });

    });
});

app.get("/rider", (req, res) => {

    if (!req.session.user) {
        return res.redirect("/login");
    }

    const riderId = req.session.user.id;

    const userQuery = "SELECT * FROM users WHERE id = ?";

    connection.query(userQuery, [riderId], (err, userResult) => {

        if (err) return res.send("Error loading user");

        const user = userResult[0];

        const loanQuery = `
            SELECT * FROM loans 
            WHERE rider_id = ?
            ORDER BY created_at DESC
            LIMIT 1
        `;

        connection.query(loanQuery, [riderId], (err, loanResult) => {

            if (err) return res.send("Error loading loan");

            if (loanResult.length === 0) {
                return res.render("rider", {
                    user,
                    loanStatus: "No Loan",
                    progress: 0
                });
            }

            const loan = loanResult[0];

            const paymentQuery = `
                SELECT COALESCE(SUM(amount_paid),0) AS total_paid
                FROM payments
                WHERE loan_id = ?
            `;

            connection.query(paymentQuery, [loan.id], (err, payResult) => {

                if (err) return res.send("Error payments");

                const totalPaid = payResult[0].total_paid || 0;
                const totalAmount = loan.total_amount || 0;

                let progress = 0;

                if (totalAmount > 0) {
                    progress = (totalPaid / totalAmount) * 100;
                }

                progress = Math.min(progress, 100).toFixed(0);

                res.render("rider", {
                    user,
                    loanStatus: loan.status,
                    progress: Number(progress)
                });

            });
        });
    });
});

app.get("/loans/approve/:id", (req, res) => {

    const loanId = req.params.id;

    const sql = `
        UPDATE loans 
        SET status = 'approved' 
        WHERE id = ?
    `;

    connection.query(sql, [loanId], (err) => {

        if (err) {
            console.error(err);
            return res.send("Error approving loan");
        }

        res.redirect("/loan-view");
    });
});

app.get("/loans/reject/:id", (req, res) => {

    const loanId = req.params.id;

    const sql = "UPDATE loans SET status = 'rejected' WHERE id = ?";

    connection.query(sql, [loanId], (err) => {

        if (err) {
            console.error(err);
            return res.send("Error rejecting loan");
        }

        console.log("Loan rejected:", loanId); // ✅ debug

        res.redirect("/loan-view");
    });
});
app.put("/users/update/:id", (req, res) => {

    const id = req.params.id;
    const { full_name, phone, location, role } = req.body;

    const sql = `
        UPDATE users 
        SET full_name=?, phone=?, location=?, role=? 
        WHERE id=?
    `;

    connection.query(sql, [full_name, phone, location, role, id], (err) => {

        if (err) {
            return res.json({ success: false });
        }

        res.json({ success: true });
    });
}); 
app.get("/user/delete/:id", (req, res) => {

    const id = req.params.id;

    connection.query("DELETE FROM users WHERE id = ?", [id], (err) => {

        if (err) {
            console.error(err);
            return res.send("Delete failed");
        }

        res.redirect("/users"); // must exist route
    });
});    
app.get("/admin", async (req, res) => {
    try {

        const ridersQuery = "SELECT COUNT(*) AS totalRiders FROM users WHERE role='rider'";

        const activeLoansQuery = "SELECT COUNT(*) AS activeLoans FROM loans WHERE status='active'";

        const defaultUsersQuery = `
            SELECT COUNT(DISTINCT l.rider_id) AS defaultUsers
            FROM loans l
            LEFT JOIN (
                SELECT loan_id, SUM(amount_paid) AS total_paid
                FROM payments
                GROUP BY loan_id
            ) p ON l.id = p.loan_id
            WHERE l.status = 'active'
            AND (p.total_paid IS NULL OR p.total_paid < l.total_amount)
        `;

        const revenueQuery = "SELECT COALESCE(SUM(amount_paid),0) AS revenue FROM payments";

        // 🔥 RUN ALL QUERIES AT ONCE (FASTER)
        const [riders, loans, defaults, revenue] = await Promise.all([
            new Promise((resolve, reject) => {
                connection.query(ridersQuery, (err, res) => err ? reject(err) : resolve(res));
            }),
            new Promise((resolve, reject) => {
                connection.query(activeLoansQuery, (err, res) => err ? reject(err) : resolve(res));
            }),
            new Promise((resolve, reject) => {
                connection.query(defaultUsersQuery, (err, res) => err ? reject(err) : resolve(res));
            }),
            new Promise((resolve, reject) => {
                connection.query(revenueQuery, (err, res) => err ? reject(err) : resolve(res));
            })
        ]);

        // ✅ SAFE DATA EXTRACTION
        res.render("admin", {
            totalRiders: riders[0]?.totalRiders || 0,
            activeLoans: loans[0]?.activeLoans || 0,
            defaultUsers: defaults[0]?.defaultUsers || 0,
            revenue: revenue[0]?.revenue || 0
        });

    } catch (error) {
        console.error("ADMIN DASHBOARD ERROR:", error);
        res.send("Server error loading dashboard");
    }
});
   app.get("/revenue", (req, res) => {

    const sql = `
        SELECT 
            DATE(payment_date) AS date,
            SUM(amount_paid) AS total
        FROM payments
        GROUP BY DATE(payment_date)
        ORDER BY date DESC
    `;

    connection.query(sql, (err, results) => {

        if (err) {
            console.error(err);
            return res.send("Error loading revenue");
        }

        res.render("revenue", {
            data: results || []
        });

    });

}); 


app.get("/investor", (req, res) => {

    const totalSql = `
        SELECT COALESCE(SUM(total_amount),0) AS totalInvestment
        FROM loans
    `;

    const activeSql = `
        SELECT COUNT(*) AS activeInvestments
        FROM loans
        WHERE status = 'active'
    `;

    const repaymentSql = `
        SELECT COALESCE(SUM(amount_paid),0) AS totalRepayments
        FROM payments
    `;

    const profitSql = `
        SELECT COALESCE(SUM((total_amount * interest_rate)/100),0) AS expectedProfit
        FROM loans
    `;

    connection.query(totalSql, (err, totalRes) => {
        if (err) return res.send("Total SQL error");

        connection.query(activeSql, (err, activeRes) => {
            if (err) return res.send("Active SQL error");

            connection.query(repaymentSql, (err, repayRes) => {
                if (err) return res.send("Repayment SQL error");

                connection.query(profitSql, (err, profitRes) => {
                    if (err) return res.send("Profit SQL error");

                    // IMPORTANT: ALWAYS SEND ALL VARIABLES
                    res.render("investor", {
                        totalInvestment: totalRes[0].totalInvestment || 0,
                        activeInvestments: activeRes[0].activeInvestments || 0,
                        totalRepayments: repayRes[0].totalRepayments || 0,
                        expectedProfit: profitRes[0].expectedProfit || 0
                    });
                });

            });

        });

    });

});
app.listen(port, () => {
  console.log(`server running on port http://localhost:${port}`);
});