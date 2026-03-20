<?php
require_once __DIR__ . "/../../models/Appointment.php";
require_once __DIR__ . "/../../models/User.php";

$appointments = Appointment::all();
$dentists = User::allDentists();
?>

<h1 class="text-2xl font-bold mb-4">All Appointments</h1>

<table class="w-full bg-white shadow rounded">
  <thead class="bg-gray-100">
    <tr>
      <th class="p-3">Patient</th>
      <th class="p-3">Dentist</th>
      <th class="p-3">Date</th>
      <th class="p-3">Status</th>
      <th class="p-3">Action</th>
    </tr>
  </thead>

  <tbody>
  <?php foreach($appointments as $a): ?>
    <tr class="border-t">
      <td class="p-3"><?= $a['patient'] ?></td>

      <td class="p-3">
        <form method="POST" action="actions/assign_dentist.php">
          <input type="hidden" name="id" value="<?= $a['id'] ?>">
          <select name="dentist_id" onchange="this.form.submit()"
                  class="border p-1 rounded">
            <option value="">-- Select --</option>
            <?php foreach($dentists as $d): ?>
              <option value="<?= $d['id'] ?>"
                <?= $a['dentist_id']==$d['id']?'selected':'' ?>>
                <?= $d['name'] ?>
              </option>
            <?php endforeach; ?>
          </select>
        </form>
      </td>

      <td class="p-3"><?= $a['appointment_date'] ?></td>

      <td class="p-3 font-bold <?= $a['status']=='pending'?'text-orange-500':'text-green-600' ?>">
        <?= ucfirst($a['status']) ?>
      </td>

      <td class="p-3 space-x-2">
        <a href="actions/update_status.php?id=<?= $a['id'] ?>&status=confirmed"
           class="text-green-600">Confirm</a>
        |
        <a href="actions/update_status.php?id=<?= $a['id'] ?>&status=cancelled"
           class="text-red-600">Cancel</a>
      </td>
    </tr>
  <?php endforeach; ?>
  </tbody>
</table>
