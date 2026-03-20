<?php
require_once "../app/models/Payment.php";
require_once "../app/models/User.php";

$uid = $_SESSION['user']['id'];
$payments = Payment::forPatient($uid);
?>

<h2 class="text-xl font-bold mb-4">My Bills</h2>

<div class="bg-white rounded shadow">
<?php foreach($payments as $p): ?>
  <div class="border-b p-4 flex justify-between">
    <div>
      Appointment #<?= $p['appointment_id'] ?>
    </div>
    <div>
      ₱<?= $p['amount'] ?> — <?= $p['status'] ?>
    </div>
  </div>
<?php endforeach; ?>
</div>
